import 'dart:async';
import 'dart:io';
import 'dart:math';

import '../engine/bandwidth_limiter.dart';
import '../engine/download_exceptions.dart';
import '../engine/resumable_transfer.dart';
import '../settings/app_settings.dart';
import '../storage/file_naming.dart';
import '../storage/json_file_store.dart';
import 'download_task.dart';

/// Produces the file of [task], downloading its streams through [TaskRun.download].
///
/// Throwing fails the attempt; the queue classifies the error and decides whether to retry.
typedef TaskRunner = Future<void> Function(DownloadTask task, TaskRun run);

/// Runs download tasks with bounded concurrency and persists them across restarts.
///
/// - Playlists are scheduled fairly: a free slot goes to the group with the fewest running tasks.
/// - Failed tasks are restarted [AppSettings.autoRetryAttempts] times with backoff; fatal errors fail at once.
/// - Tasks that were active when the app died are re-queued by [load] and resume from their part files.
/// - While [online] is false no task starts; setting it back to true wakes waiting transfers immediately.
class QueueManager {
  QueueManager({
    required String storePath,
    required this.runner,
    AppSettings settings = const AppSettings(),
    this.transferConfig = const TransferConfig(),
    this.retryBackoff = const Duration(seconds: 5),
    this.maxRetryBackoff = const Duration(minutes: 5),
    HttpClient? httpClient,
    Random? random,
  })  : _store = JsonFileStore(storePath),
        _settings = settings,
        _limiter = BandwidthLimiter(settings.speedLimitKBps * 1024),
        _httpClient = httpClient,
        _random = random ?? Random();

  final TaskRunner runner;

  /// Base engine configuration; connections and stall timeout come from the settings.
  final TransferConfig transferConfig;
  final Duration retryBackoff;
  final Duration maxRetryBackoff;

  final JsonFileStore _store;
  final BandwidthLimiter _limiter;
  final HttpClient? _httpClient;
  final Random _random;
  final _tasks = <DownloadTask>[];
  final _runs = <String, TaskRun>{};
  final _timers = <String, Timer>{};
  final _changes = StreamController<List<DownloadTask>>.broadcast();
  AppSettings _settings;
  bool _online = true;
  bool _disposed = false;

  /// Snapshot of every task in queue order.
  List<DownloadTask> get tasks => [for (final task in _tasks) task.copy()];

  /// Emits a new snapshot after every change, including progress.
  Stream<List<DownloadTask>> get changes => _changes.stream;

  AppSettings get settings => _settings;

  set settings(AppSettings value) {
    if (value.speedLimitKBps != _settings.speedLimitKBps) _limiter.bytesPerSecond = value.speedLimitKBps * 1024;
    _settings = value;
    _pump();
  }

  bool get online => _online;

  set online(bool value) {
    if (_online == value) return;
    _online = value;
    if (!value) return;
    for (final run in _runs.values) {
      run._retryNow();
    }
    for (final task in _tasks.where((t) => t.status == TaskStatus.waitingForNetwork)) {
      _requeue(task);
    }
    _pump();
  }

  /// Restores saved tasks; ones that were active when the app stopped are queued again.
  Future<void> load() async {
    final document = await _store.read();
    final items = document is Map<String, dynamic> ? document['tasks'] : null;
    for (final item in items is List<dynamic> ? items : const []) {
      try {
        _tasks.add(DownloadTask.fromJson(item as Map<String, dynamic>));
      } on Object {
        continue; // A corrupt entry must not block the rest of the queue.
      }
    }
    for (final task in _tasks) {
      if (task.status.isFinished || task.status == TaskStatus.paused) continue;
      task
        ..status = TaskStatus.queued
        ..retryAt = null;
    }
    _changed();
    _pump();
  }

  /// Adds downloads, applying the collision policy. Skipped ones are left out of the result.
  Future<List<DownloadTask>> addAll(Iterable<DownloadRequest> requests) async {
    final added = <DownloadTask>[];
    for (final request in requests) {
      final taken = [
        for (final t in _tasks)
          if (t.status != TaskStatus.completed && t.status != TaskStatus.canceled) t.savePath,
      ];
      final savePath = await resolveCollision(request.savePath, _settings.collisionPolicy, taken: taken);
      if (savePath == null) continue;
      final task = DownloadTask(
        id: '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${_random.nextInt(1 << 32).toRadixString(36)}',
        url: request.url,
        title: request.title,
        savePath: savePath,
        groupId: request.groupId,
        groupTitle: request.groupTitle,
        source: request.source,
        status: _settings.autoStart ? TaskStatus.queued : TaskStatus.paused,
      );
      _tasks.add(task);
      added.add(task.copy());
    }
    if (added.isNotEmpty) {
      _changed();
      _pump();
    }
    return added;
  }

  Future<DownloadTask?> add(DownloadRequest request) async => (await addAll([request])).firstOrNull;

  void pause(String id) {
    final task = _find(id);
    if (task == null) return;
    final run = _runs[id];
    if (run != null) return run._stop(StopReason.paused);
    if (task.status.isFinished || task.status == TaskStatus.paused) return;
    _timers.remove(id)?.cancel();
    task
      ..status = TaskStatus.paused
      ..retryAt = null;
    _changed();
  }

  /// Queues a paused task, or retries a waiting one now.
  void resume(String id) {
    final task = _find(id);
    if (task == null || _runs.containsKey(id) || task.status.isFinished) return;
    _requeue(task);
    _pump();
  }

  /// Stops the task and deletes its partial files.
  Future<void> cancel(String id) async {
    final task = _find(id);
    if (task == null) return;
    final run = _runs[id];
    if (run != null) {
      run._stop(StopReason.canceled);
      return run._finished;
    }
    if (task.status == TaskStatus.completed || task.status == TaskStatus.canceled) return;
    _timers.remove(id)?.cancel();
    await _deleteTemporaryFiles(task);
    task
      ..status = TaskStatus.canceled
      ..retryAt = null;
    _changed();
  }

  /// Restarts a failed or canceled task with a fresh retry budget.
  void retry(String id) {
    final task = _find(id);
    if (task == null || (task.status != TaskStatus.failed && task.status != TaskStatus.canceled)) return;
    task
      ..attempts = 0
      ..error = null;
    _requeue(task);
    _pump();
  }

  /// Removes the task, deleting its partial files and, when [deleteFile] is set, the finished file.
  Future<void> remove(String id, {bool deleteFile = false}) async {
    final task = _find(id);
    if (task == null) return;
    if (_runs.containsKey(id)) await cancel(id);
    _timers.remove(id)?.cancel();
    await _deleteTemporaryFiles(task);
    if (deleteFile && task.status == TaskStatus.completed) await _tryDelete(File(task.savePath));
    _tasks.remove(task);
    _changed();
    _pump();
  }

  void pauseAll() {
    for (final task in List.of(_tasks)) {
      pause(task.id);
    }
  }

  void resumeAll() {
    for (final task in _tasks) {
      if (!_runs.containsKey(task.id) && !task.status.isFinished) _requeue(task);
    }
    _pump();
  }

  /// Pauses running tasks (they resume on the next [load]) and saves the queue.
  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    for (final timer in _timers.values) {
      timer.cancel();
    }
    _timers.clear();
    final runs = List.of(_runs.values);
    for (final run in runs) {
      run
        .._requeue = true
        .._stop(StopReason.paused);
    }
    await Future.wait(runs.map((r) => r._finished));
    await _save();
    await _changes.close();
  }

  DownloadTask? _find(String id) => _tasks.where((t) => t.id == id).firstOrNull;

  void _pump() {
    if (_disposed || !_online) return;
    while (_runs.length < _settings.maxConcurrentDownloads) {
      final next = _nextTask();
      if (next == null) return;
      _start(next);
    }
  }

  /// The first queued task of the group with the fewest running tasks.
  DownloadTask? _nextTask() {
    final running = <String, int>{};
    for (final run in _runs.values) {
      running.update(run._task.groupKey, (n) => n + 1, ifAbsent: () => 1);
    }
    DownloadTask? best;
    var bestRunning = 0;
    final seen = <String>{};
    for (final task in _tasks) {
      if (task.status != TaskStatus.queued || !seen.add(task.groupKey)) continue;
      final count = running[task.groupKey] ?? 0;
      if (best == null || count < bestRunning) {
        best = task;
        bestRunning = count;
      }
    }
    return best;
  }

  void _start(DownloadTask task) {
    final run = TaskRun._(this, task);
    _runs[task.id] = run;
    final startBytes = task.receivedBytes;
    task
      ..status = TaskStatus.downloading
      ..error = null
      ..retryAt = null;
    _changed();
    run._finished = Future(() => runner(task, run)).then<Object?>((_) => null, onError: (Object e) => e).then(
          (error) => _finish(task, run, error, madeProgress: task.receivedBytes > startBytes),
        );
  }

  Future<void> _finish(DownloadTask task, TaskRun run, Object? error, {required bool madeProgress}) async {
    _runs.remove(task.id);
    task
      ..bytesPerSecond = 0
      ..retryAt = null;
    if (error == null) {
      // Streams of an earlier attempt that picked another format would otherwise be orphaned.
      await _deleteTemporaryFiles(task);
      task
        ..status = TaskStatus.completed
        ..completedAt = DateTime.now()
        ..error = null
        ..attempts = 0
        ..transfers.clear();
      try {
        task.receivedBytes = task.totalBytes = await File(task.savePath).length();
      } on FileSystemException {
        // The runner reported success; keep the transfer totals.
      }
    } else if (run.stopReason == StopReason.canceled) {
      await _deleteTemporaryFiles(task);
      task
        ..status = TaskStatus.canceled
        ..receivedBytes = 0
        ..transfers.clear();
    } else if (run.stopReason == StopReason.paused) {
      task.status = run._requeue ? TaskStatus.queued : TaskStatus.paused;
    } else {
      _fail(task, classifyError(error), madeProgress: madeProgress);
    }
    _changed();
    _pump();
  }

  void _fail(DownloadTask task, DownloadException failure, {required bool madeProgress}) {
    task.error = failure.message;
    if (madeProgress) task.attempts = 0;
    if (failure is NetworkException) {
      // Raised outside the engine (e.g. while resolving); waits for the network without using up retries.
      return _scheduleRetry(task, TaskStatus.waitingForNetwork, retryBackoff);
    }
    if (failure is FatalDownloadException ||
        failure is TransferStoppedException ||
        task.attempts >= _settings.autoRetryAttempts) {
      task.status = TaskStatus.failed;
      return;
    }
    task.attempts++;
    _scheduleRetry(task, TaskStatus.retrying, backoffDelay(task.attempts, retryBackoff, maxRetryBackoff, _random));
  }

  void _scheduleRetry(DownloadTask task, TaskStatus status, Duration delay) {
    task
      ..status = status
      ..retryAt = DateTime.now().add(delay);
    if (_disposed) return;
    _timers[task.id] = Timer(delay, () {
      _requeue(task);
      _pump();
    });
  }

  void _requeue(DownloadTask task) {
    _timers.remove(task.id)?.cancel();
    if (_runs.containsKey(task.id) || task.status == TaskStatus.queued) return;
    task
      ..status = TaskStatus.queued
      ..retryAt = null;
    _changed();
  }

  Future<void> _deleteTemporaryFiles(DownloadTask task) async {
    for (final MapEntry(key: path, value: state) in task.transfers.entries) {
      try {
        await ResumableTransfer.deleteFiles(path, state);
      } on FileSystemException {
        // Locked or already gone; nothing else to do.
      }
      // A finished stream that still awaits processing is temporary too; the final file never is.
      if (path != task.savePath) await _tryDelete(File(path));
    }
  }

  void _changed({bool persist = true}) {
    if (persist) _save();
    if (!_changes.isClosed) _changes.add(tasks);
  }

  Future<void> _save() => _store.write({
        'version': 1,
        'tasks': [for (final task in _tasks) task.toJson()]
      })
          // Part files stay the source of truth; the next change saves again.
          .catchError((Object _) {});

  TransferConfig get _transferConfig => transferConfig.copyWith(
        connections: _settings.connectionsPerDownload,
        stallTimeout: Duration(seconds: _settings.stallTimeoutSeconds),
      );

  static Future<void> _tryDelete(File file) async {
    try {
      if (await file.exists()) await file.delete();
    } on FileSystemException {
      // Locked or already gone.
    }
  }
}

/// Handle given to a [TaskRunner] for one attempt of one task.
class TaskRun {
  TaskRun._(this._manager, this._task);

  final QueueManager _manager;
  final DownloadTask _task;
  final _transfers = <ResumableTransfer>{};
  final _progress = <String, TransferProgress>{};
  final _stopped = Completer<void>();
  StopReason? _stopReason;
  bool _requeue = false;
  late final Future<void> _finished;

  /// Set when the user paused or canceled the task; the runner should stop promptly.
  StopReason? get stopReason => _stopReason;

  /// Completes when the task is paused or canceled, to abort work other than [download].
  Future<void> get whenStopped => _stopped.future;

  void throwIfStopped() {
    if (_stopReason != null) throw TransferStoppedException(_stopReason!);
  }

  /// Reports work the engine does not see, e.g. [TaskStatus.processing] while merging.
  void setStatus(TaskStatus status) {
    if (_task.status == status) return;
    _task.status = status;
    _manager._changed();
  }

  /// Downloads [url] to [savePath], resuming from the state saved for that path.
  ///
  /// Progress, pause/cancel, network waits and checkpoints are wired to the task.
  Future<void> download({
    required Uri url,
    required String savePath,
    Map<String, String> headers = const {},
    UrlRefresher? refreshUrl,
  }) async {
    throwIfStopped();
    final transfer = ResumableTransfer(
      url: url,
      savePath: savePath,
      state: _task.transfers[savePath]?.copy(),
      config: _manager._transferConfig,
      headers: headers,
      refreshUrl: refreshUrl,
      limiter: _manager._limiter,
      httpClient: _manager._httpClient,
      onProgress: (progress) => _onProgress(savePath, progress),
      onStatus: _onStatus,
      onCheckpoint: (state) {
        _task.transfers[savePath] = state;
        _manager._save();
      },
    );
    _transfers.add(transfer);
    try {
      await transfer.run();
    } finally {
      _transfers.remove(transfer);
    }
  }

  void _onProgress(String path, TransferProgress progress) {
    _progress[path] = progress;
    var received = 0, total = 0;
    var speed = 0.0;
    var totalKnown = true;
    for (final p in _progress.values) {
      received += p.receivedBytes;
      speed += p.bytesPerSecond;
      if (p.totalBytes == null) totalKnown = false;
      total += p.totalBytes ?? 0;
    }
    _task
      ..receivedBytes = received
      ..totalBytes = totalKnown ? total : null
      ..bytesPerSecond = speed;
    _manager._changed(persist: false);
  }

  void _onStatus(TransferStatus status) {
    final next = switch (status.phase) {
      TransferPhase.waitingForNetwork => TaskStatus.waitingForNetwork,
      TransferPhase.retrying => TaskStatus.retrying,
      TransferPhase.merging => TaskStatus.processing,
      _ => TaskStatus.downloading,
    };
    final retryAt = status.retryIn == null ? null : DateTime.now().add(status.retryIn!);
    final statusChanged = _task.status != next;
    if (!statusChanged && retryAt == null && _task.retryAt == null) return;
    _task
      ..status = next
      ..error = status.error?.message
      ..retryAt = retryAt;
    _manager._changed(persist: statusChanged);
  }

  void _stop(StopReason reason) {
    if (_stopReason == null || reason == StopReason.canceled) _stopReason = reason;
    if (!_stopped.isCompleted) _stopped.complete();
    for (final transfer in _transfers) {
      reason == StopReason.canceled ? transfer.cancel() : transfer.pause();
    }
  }

  void _retryNow() {
    for (final transfer in _transfers) {
      transfer.retryNow();
    }
  }
}
