import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;
import 'package:test/test.dart';

import 'support/fake_media_server.dart';

const _size = 1024 * 1024;

const _fastTransfer = TransferConfig(
  chunkSize: 128 * 1024,
  baseBackoff: Duration(milliseconds: 10),
  maxBackoff: Duration(milliseconds: 50),
  maxNetworkBackoff: Duration(milliseconds: 50),
  progressInterval: Duration(milliseconds: 20),
);

/// Runner whose attempts finish only when the test says so.
class ControlledRunner {
  final started = <String>[];
  final _attempts = <String, Completer<void>>{};

  Future<void> call(DownloadTask task, TaskRun run) {
    started.add(task.title);
    final attempt = _attempts[task.title] = Completer<void>();
    return Future.any([attempt.future, run.whenStopped.then((_) => run.throwIfStopped())]);
  }

  void finish(String title, [Object? error]) {
    final attempt = _attempts.remove(title)!;
    error == null ? attempt.complete() : attempt.completeError(error);
  }
}

Future<DownloadTask> waitFor(QueueManager queue, bool Function(DownloadTask task) test) async {
  final current = queue.tasks.where(test).firstOrNull;
  if (current != null) return current;
  final tasks = await queue.changes.firstWhere((tasks) => tasks.any(test)).timeout(const Duration(seconds: 10));
  return tasks.firstWhere(test);
}

Future<void> settle() => Future<void>.delayed(const Duration(milliseconds: 20));

void main() {
  late Directory dir;
  late String storePath;
  final queues = <QueueManager>[];

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('mediaflow_queue');
    storePath = p.join(dir.path, 'tasks.json');
  });

  tearDown(() async {
    for (final queue in queues) {
      await queue.dispose();
    }
    queues.clear();
    // Windows may briefly keep just-replaced files pending deletion (e.g. while scanned).
    for (var attempt = 1;; attempt++) {
      try {
        return await dir.delete(recursive: true);
      } on FileSystemException {
        if (attempt == 5) rethrow;
        await Future<void>.delayed(Duration(milliseconds: 50 * attempt));
      }
    }
  });

  QueueManager makeQueue(TaskRunner runner, {AppSettings settings = const AppSettings(), HttpClient? client}) {
    final queue = QueueManager(
      storePath: storePath,
      runner: runner,
      settings: settings,
      transferConfig: _fastTransfer,
      retryBackoff: const Duration(milliseconds: 10),
      maxRetryBackoff: const Duration(milliseconds: 50),
      httpClient: client,
    );
    queues.add(queue);
    return queue;
  }

  DownloadRequest request(String title, {String? group}) =>
      DownloadRequest(url: 'https://example.com/$title', title: title, savePath: p.join(dir.path, '$title.mp4'), groupId: group);

  group('scheduling', () {
    test('never runs more tasks than the concurrency limit', () async {
      final runner = ControlledRunner();
      final queue = makeQueue(runner.call, settings: const AppSettings(maxConcurrentDownloads: 2));
      await queue.addAll([for (final t in ['a', 'b', 'c', 'd']) request(t)]);
      await settle();
      expect(runner.started, ['a', 'b']);

      runner.finish('a');
      await waitFor(queue, (t) => t.title == 'a' && t.status == TaskStatus.completed);
      await settle();
      expect(runner.started, ['a', 'b', 'c']);
    });

    test('gives a free slot to the group with the fewest running tasks', () async {
      final runner = ControlledRunner();
      final queue = makeQueue(runner.call, settings: const AppSettings(maxConcurrentDownloads: 2));
      await queue.addAll([
        for (var i = 1; i <= 4; i++) request('A$i', group: 'A'),
        request('S'),
        for (var i = 1; i <= 2; i++) request('B$i', group: 'B'),
      ]);
      await settle();
      expect(runner.started, ['A1', 'S'], reason: 'a single video is not stuck behind a playlist');

      runner.finish('A1');
      await settle();
      runner.finish('S');
      await settle();
      expect(runner.started, ['A1', 'S', 'A2', 'B1'], reason: 'playlists alternate');
    });

    test('adds tasks paused when auto-start is off', () async {
      final runner = ControlledRunner();
      final queue = makeQueue(runner.call, settings: const AppSettings(autoStart: false));
      final task = await queue.add(request('a'));
      await settle();
      expect(task!.status, TaskStatus.paused);
      expect(runner.started, isEmpty);

      queue.resume(task.id);
      await settle();
      expect(runner.started, ['a']);
    });
  });

  group('retries', () {
    test('restarts a failed attempt automatically', () async {
      var runs = 0;
      final queue = makeQueue((task, run) async {
        if (++runs < 3) throw const ServerException('busy', 503);
      });
      await queue.add(request('a'));
      final task = await waitFor(queue, (t) => t.status == TaskStatus.completed);
      expect(runs, 3);
      expect(task.attempts, 0);
    });

    test('fails after the retry budget is used up', () async {
      var runs = 0;
      final queue = makeQueue((task, run) async {
        runs++;
        throw const ServerException('busy', 503);
      }, settings: const AppSettings(autoRetryAttempts: 2));
      await queue.add(request('a'));
      final task = await waitFor(queue, (t) => t.status == TaskStatus.failed);
      expect(runs, 3);
      expect(task.error, 'busy');

      queue.retry(task.id);
      await waitFor(queue, (t) => t.status == TaskStatus.failed && runs == 6);
    });

    test('does not retry fatal errors', () async {
      var runs = 0;
      final queue = makeQueue((task, run) async {
        runs++;
        throw const FatalDownloadException('gone', statusCode: 404);
      });
      await queue.add(request('a'));
      await waitFor(queue, (t) => t.status == TaskStatus.failed);
      await settle();
      expect(runs, 1);
    });

    test('waits for the network and retries as soon as it is back', () async {
      var runs = 0;
      final queue = QueueManager(
        storePath: storePath,
        retryBackoff: const Duration(hours: 1),
        runner: (task, run) async {
          if (++runs == 1) throw const NetworkException('offline');
        },
      );
      queues.add(queue);
      await queue.add(request('a'));
      await waitFor(queue, (t) => t.status == TaskStatus.waitingForNetwork);

      queue.online = false;
      queue.online = true;
      await waitFor(queue, (t) => t.status == TaskStatus.completed);
      expect(runs, 2);
    });

    test('starts nothing while offline', () async {
      final runner = ControlledRunner();
      final queue = makeQueue(runner.call)..online = false;
      await queue.add(request('a'));
      await settle();
      expect(runner.started, isEmpty);

      queue.online = true;
      await settle();
      expect(runner.started, ['a']);
    });
  });

  group('files', () {
    test('renames or skips colliding targets', () async {
      await File(p.join(dir.path, 'a.mp4')).writeAsString('existing');
      final runner = ControlledRunner();
      final queue = makeQueue(runner.call);
      final added = await queue.addAll([request('a'), request('a')]);
      expect(added.map((t) => p.basename(t.savePath)), ['a (1).mp4', 'a (2).mp4']);

      queue.settings = queue.settings.copyWith(collisionPolicy: CollisionPolicy.skip);
      expect(await queue.add(request('a')), isNull);
    });
  });

  group('with the real engine', () {
    late FakeMediaServer server;

    setUp(() async {
      server = FakeMediaServer(randomBytes(_size))..chunkDelay = const Duration(milliseconds: 5);
      await server.start();
    });

    tearDown(() => server.close());

    Future<void> download(DownloadTask task, TaskRun run) => run.download(url: server.url, savePath: task.savePath);

    List<int> rangeStarts() => [
          for (final r in server.requestedRanges)
            if (r != null && r != 'bytes=0-0') int.parse(RegExp(r'bytes=(\d+)-').firstMatch(r)![1]!),
        ];

    const oneConnection = AppSettings(connectionsPerDownload: 1);

    test('pauses and resumes from the bytes on disk', () async {
      final queue = makeQueue(download, settings: oneConnection);
      final added = await queue.add(request('video'));
      await waitFor(queue, (t) => t.receivedBytes > 200 * 1024);
      queue.pause(added!.id);
      final paused = await waitFor(queue, (t) => t.status == TaskStatus.paused);
      expect(File('${added.savePath}.part').existsSync(), isTrue);

      server.chunkDelay = null;
      server.requestedRanges.clear();
      queue.resume(added.id);
      final done = await waitFor(queue, (t) => t.status == TaskStatus.completed);
      expect(await File(added.savePath).readAsBytes(), server.payload);
      expect(done.totalBytes, _size);
      expect(rangeStarts().first, greaterThanOrEqualTo(paused.receivedBytes));
    });

    test('cancel deletes partial files', () async {
      final queue = makeQueue(download, settings: oneConnection);
      final added = await queue.add(request('video'));
      await waitFor(queue, (t) => t.receivedBytes > 0);
      await queue.cancel(added!.id);
      expect(queue.tasks.single.status, TaskStatus.canceled);
      expect(dir.listSync().map((e) => p.basename(e.path)), isNot(contains(startsWith('video'))));
    });

    test('resumes a download that was running when the app crashed', () async {
      final savePath = p.join(dir.path, 'video.mp4');
      const half = _size ~/ 2;
      await File('$savePath.part').writeAsBytes(server.payload.sublist(0, half));
      final crashed = DownloadTask(
        id: 't1',
        url: server.url.toString(),
        title: 'video',
        savePath: savePath,
        status: TaskStatus.downloading,
        transfers: {
          savePath: TransferState(
            totalBytes: _size,
            rangeSupported: true,
            segments: [const TransferSegment(start: 0, end: _size - 1)],
          ),
        },
      );
      await File(storePath).writeAsString(jsonEncode({'version': 1, 'tasks': [crashed.toJson()]}));

      server.chunkDelay = null;
      final queue = makeQueue(download, settings: oneConnection);
      await queue.load();
      await waitFor(queue, (t) => t.status == TaskStatus.completed);
      expect(await File(savePath).readAsBytes(), server.payload);
      expect(rangeStarts().first, half);
    });

    test('dispose keeps running tasks queued for the next start', () async {
      final first = makeQueue(download, settings: oneConnection);
      await first.add(request('video'));
      await waitFor(first, (t) => t.receivedBytes > 0);
      await first.dispose();
      final saved = jsonDecode(await File(storePath).readAsString()) as Map<String, dynamic>;
      expect(((saved['tasks'] as List<dynamic>).single as Map<String, dynamic>)['status'], 'queued');

      server.chunkDelay = null;
      final second = makeQueue(download, settings: oneConnection);
      await second.load();
      final done = await waitFor(second, (t) => t.status == TaskStatus.completed);
      expect(await File(done.savePath).readAsBytes(), server.payload);
    });
  });
}
