import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'bandwidth_limiter.dart';
import 'download_exceptions.dart';
import 'speed_meter.dart';
import 'transfer_state.dart';

const defaultUserAgent =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) '
    'Chrome/131.0 Safari/537.36';

class TransferConfig {
  const TransferConfig({
    this.connections = 1,
    this.chunkSize = 8 * 1024 * 1024,
    this.minSegmentSize = 2 * 1024 * 1024,
    this.connectTimeout = const Duration(seconds: 30),
    this.stallTimeout = const Duration(seconds: 30),
    this.maxRetries = 5,
    this.maxLinkRefreshes = 3,
    this.baseBackoff = const Duration(seconds: 1),
    this.maxBackoff = const Duration(seconds: 60),
    this.maxNetworkBackoff = const Duration(seconds: 30),
    this.progressInterval = const Duration(milliseconds: 250),
    this.userAgent = defaultUserAgent,
  });

  /// Parallel byte-range connections used when the server supports ranges.
  final int connections;

  /// Size of each ranged request; small chunks avoid per-connection throttling. 0 = one request per segment.
  final int chunkSize;

  /// A file is only split when every segment gets at least this many bytes.
  final int minSegmentSize;
  final Duration connectTimeout;

  /// A connection that delivers no bytes for this long is dropped and resumed.
  final Duration stallTimeout;

  /// Consecutive server failures without progress before giving up. Network errors never give up.
  final int maxRetries;

  /// Consecutive link refreshes without progress before giving up.
  final int maxLinkRefreshes;
  final Duration baseBackoff;
  final Duration maxBackoff;
  final Duration maxNetworkBackoff;
  final Duration progressInterval;
  final String userAgent;

  TransferConfig copyWith({int? connections, Duration? stallTimeout}) => TransferConfig(
        connections: connections ?? this.connections,
        chunkSize: chunkSize,
        minSegmentSize: minSegmentSize,
        connectTimeout: connectTimeout,
        stallTimeout: stallTimeout ?? this.stallTimeout,
        maxRetries: maxRetries,
        maxLinkRefreshes: maxLinkRefreshes,
        baseBackoff: baseBackoff,
        maxBackoff: maxBackoff,
        maxNetworkBackoff: maxNetworkBackoff,
        progressInterval: progressInterval,
        userAgent: userAgent,
      );
}

enum TransferPhase { probing, refreshingLink, downloading, waitingForNetwork, retrying, merging, completed }

class TransferStatus {
  const TransferStatus(this.phase, {this.error, this.retryIn});

  final TransferPhase phase;
  final DownloadException? error;
  final Duration? retryIn;
}

class TransferProgress {
  const TransferProgress({required this.receivedBytes, this.totalBytes, this.bytesPerSecond = 0});

  final int receivedBytes;
  final int? totalBytes;
  final double bytesPerSecond;

  double? get fraction =>
      totalBytes == null || totalBytes == 0 ? null : (receivedBytes / totalBytes!).clamp(0, 1);

  Duration? get eta {
    if (totalBytes == null || bytesPerSecond <= 0) return null;
    final remaining = max(0, totalBytes! - receivedBytes);
    return Duration(seconds: (remaining / bytesPerSecond).ceil());
  }
}

/// Returns a fresh URL for the same resource, e.g. a re-signed YouTube stream link.
typedef UrlRefresher = Future<Uri> Function();

/// Exponential backoff with equal jitter, capped at [cap].
Duration backoffDelay(int attempt, Duration base, Duration cap, [Random? random]) {
  final factor = 1 << min(max(attempt - 1, 0), 20);
  final ms = min(base.inMilliseconds * factor, cap.inMilliseconds);
  return Duration(milliseconds: ms ~/ 2 + (random ?? Random()).nextInt(ms ~/ 2 + 1));
}

/// Downloads one URL to [savePath], surviving drops, stalls, expired links and restarts.
///
/// Data is written to `.part` files next to [savePath] and renamed into place once
/// complete. Persist [state] (see [onCheckpoint]) and pass it back to a new
/// instance to resume after the app restarts.
class ResumableTransfer {
  ResumableTransfer({
    required Uri url,
    required this.savePath,
    TransferState? state,
    this.config = const TransferConfig(),
    this.headers = const {},
    this.refreshUrl,
    this.limiter,
    HttpClient? httpClient,
    this.onProgress,
    this.onStatus,
    this.onCheckpoint,
    Random? random,
  })  : _url = url,
        state = state ?? TransferState(),
        _injectedClient = httpClient,
        _random = random ?? Random();

  final String savePath;
  final TransferState state;
  final TransferConfig config;
  final Map<String, String> headers;
  final UrlRefresher? refreshUrl;
  final BandwidthLimiter? limiter;
  final void Function(TransferProgress progress)? onProgress;
  final void Function(TransferStatus status)? onStatus;
  final void Function(TransferState state)? onCheckpoint;

  final HttpClient? _injectedClient;
  final Random _random;
  final Set<HttpClientRequest> _active = {};
  late HttpClient _client;
  Uri _url;
  bool _running = false;
  bool _needsRefresh = false;
  bool _madeProgress = false;
  StopReason? _stopReason;
  Completer<void>? _wake;
  List<int> _segmentReceived = [];
  SpeedMeter _meter = SpeedMeter();

  Uri get url => _url;
  bool get isRunning => _running;
  int get receivedBytes => state.completed && state.totalBytes != null
      ? state.totalBytes!
      : _segmentReceived.fold(0, (a, b) => a + b);

  /// Stops the transfer and keeps the downloaded parts. [run] throws [TransferStoppedException].
  void pause() => _stop(StopReason.paused);

  /// Stops the transfer and deletes its parts. Use [deleteFiles] when it is not running.
  void cancel() => _stop(StopReason.canceled);

  /// Skips the current retry wait, e.g. when connectivity comes back.
  void retryNow() {
    final wake = _wake;
    if (wake != null && !wake.isCompleted) wake.complete();
  }

  /// Deletes every temporary file of a transfer.
  static Future<void> deleteFiles(String savePath, TransferState state) async {
    final count = max(1, state.segments.length);
    for (var i = 0; i < count; i++) {
      await _deleteIfExists(File(segmentPath(savePath, i, count)));
    }
    await _deleteIfExists(File('$savePath.merging'));
  }

  /// Completes when the file is at [savePath]; throws a [DownloadException] otherwise.
  Future<void> run() async {
    if (_running) throw StateError('Transfer is already running');
    _running = true;
    _stopReason = null;
    _meter = SpeedMeter();
    _client = _injectedClient ??
        (HttpClient()
          ..connectionTimeout = config.connectTimeout
          ..idleTimeout = const Duration(seconds: 15)
          ..autoUncompress = false
          ..userAgent = config.userAgent);
    final ticker = onProgress == null
        ? null
        : Timer.periodic(config.progressInterval, (_) => _emitProgress());
    try {
      await _runLoop();
    } on TransferStoppedException catch (e) {
      if (e.reason == StopReason.canceled) await deleteFiles(savePath, state);
      rethrow;
    } finally {
      ticker?.cancel();
      _emitProgress();
      _active.clear();
      if (_injectedClient == null) _client.close(force: true);
      _running = false;
    }
  }

  Future<void> _runLoop() async {
    if (state.completed && await File(savePath).exists()) {
      onStatus?.call(const TransferStatus(TransferPhase.completed));
      return;
    }
    state.completed = false;
    var failures = 0, networkFailures = 0, refreshes = 0;
    while (true) {
      _checkStopped();
      try {
        await _attempt();
        onStatus?.call(const TransferStatus(TransferPhase.completed));
        return;
      } catch (error) {
        if (_stopReason != null) throw TransferStoppedException(_stopReason!);
        final failure = classifyError(error);
        if (_madeProgress) {
          failures = networkFailures = refreshes = 0;
          _madeProgress = false;
        }
        switch (failure) {
          case LinkExpiredException() when refreshUrl != null && refreshes < config.maxLinkRefreshes:
            refreshes++;
            _needsRefresh = true;
          case SourceChangedException():
            if (++failures > config.maxRetries) throw failure;
            await _resetParts();
          case NetworkException():
            final delay = backoffDelay(++networkFailures, config.baseBackoff, config.maxNetworkBackoff, _random);
            onStatus?.call(TransferStatus(TransferPhase.waitingForNetwork, error: failure, retryIn: delay));
            await _sleep(delay);
          case ServerException():
            if (++failures > config.maxRetries) throw failure;
            final delay = backoffDelay(failures, config.baseBackoff, config.maxBackoff, _random);
            onStatus?.call(TransferStatus(TransferPhase.retrying, error: failure, retryIn: delay));
            await _sleep(delay);
          default:
            throw failure;
        }
      }
    }
  }

  Future<void> _attempt() async {
    if (_needsRefresh) {
      onStatus?.call(const TransferStatus(TransferPhase.refreshingLink));
      _url = await refreshUrl!();
      _needsRefresh = false;
    }
    onStatus?.call(const TransferStatus(TransferPhase.probing));
    await _probe();
    if (state.segments.isEmpty) _plan();
    await _loadReceived();
    onCheckpoint?.call(state.copy());
    onStatus?.call(const TransferStatus(TransferPhase.downloading));
    await _downloadSegments();
    await _finalize();
  }

  /// Learns size, range support and validators with a one-byte request.
  Future<void> _probe() async {
    final (request, response) = await _open({'range': 'bytes=0-0'});
    try {
      final int? total;
      final bool ranges;
      switch (response.statusCode) {
        case 206:
          ranges = true;
          total = _parseContentRange(response.headers.value('content-range'))?.$2;
        case 200:
          ranges = false;
          total = response.contentLength >= 0 ? response.contentLength : null;
        case 416:
          ranges = true;
          total = 0;
        default:
          throw _statusError(response.statusCode);
      }
      final etag = response.headers.value(HttpHeaders.etagHeader);
      final lastModified = response.headers.value(HttpHeaders.lastModifiedHeader);
      if (state.segments.isNotEmpty &&
          ((state.totalBytes != null && total != null && state.totalBytes != total) ||
              (state.etag != null && etag != null && state.etag != etag) ||
              (state.lastModified != null && lastModified != null && state.lastModified != lastModified) ||
              (state.rangeSupported && !ranges))) {
        await _resetParts();
      }
      state
        ..totalBytes = total
        ..etag = etag
        ..lastModified = lastModified
        ..rangeSupported = ranges;
    } finally {
      _active.remove(request);
      await response.listen(null).cancel();
      request.abort();
    }
  }

  void _plan() {
    final total = state.totalBytes;
    if (total == null) {
      state.segments = [const TransferSegment(start: 0)];
      return;
    }
    var count = 1;
    if (state.rangeSupported && config.connections > 1) {
      count = max(1, min(config.connections, total ~/ max(1, config.minSegmentSize)));
    }
    final size = total ~/ count;
    state.segments = [
      for (var i = 0; i < count; i++)
        TransferSegment(start: i * size, end: i == count - 1 ? total - 1 : (i + 1) * size - 1),
    ];
  }

  Future<void> _loadReceived() async {
    final count = state.segments.length;
    _segmentReceived = List.filled(count, 0);
    for (var i = 0; i < count; i++) {
      final file = File(segmentPath(savePath, i, count));
      if (await file.exists()) _segmentReceived[i] = await file.length();
    }
  }

  Future<void> _downloadSegments() async {
    final attempt = _Attempt();
    Object? firstError;
    StackTrace? firstStack;
    await Future.wait([
      for (var i = 0; i < state.segments.length; i++)
        _downloadSegment(i, attempt).catchError((Object error, StackTrace stack) {
          if (firstError != null) return;
          firstError = error;
          firstStack = stack;
          // One failed connection restarts the attempt; stop the others so they resume together.
          attempt.aborted = true;
          for (final request in _active.toList()) {
            request.abort();
          }
        }),
    ]);
    if (firstError != null) Error.throwWithStackTrace(firstError!, firstStack!);
  }

  Future<void> _downloadSegment(int index, _Attempt attempt) async {
    final segment = state.segments[index];
    final file = File(segmentPath(savePath, index, state.segments.length));
    final length = segment.length;
    var offset = _segmentReceived[index];
    if ((length != null && offset > length) || (!state.rangeSupported && offset > 0)) {
      await file.delete();
      offset = 0;
    }
    if (!await file.exists()) await file.create(recursive: true);
    _segmentReceived[index] = offset;

    while (length == null || offset < length) {
      if (attempt.aborted) throw const NetworkException('Attempt aborted');
      _checkStopped();
      final from = segment.start + offset;
      int? to;
      final rangeHeaders = <String, String>{};
      if (state.rangeSupported) {
        to = segment.end;
        if (to != null && config.chunkSize > 0) to = min(to, from + config.chunkSize - 1);
        rangeHeaders['range'] = 'bytes=$from-${to ?? ''}';
      }
      final (request, response) = await _open(rangeHeaders);
      try {
        var mode = FileMode.append;
        switch (response.statusCode) {
          case 206:
            if (_parseContentRange(response.headers.value('content-range'))?.$1 != from) {
              throw const ServerException('Server returned an unexpected byte range');
            }
          case 200:
            if (offset > 0 || state.segments.length > 1) {
              throw const SourceChangedException('Server stopped honoring byte ranges');
            }
            mode = FileMode.write;
          case 416 when length == null:
            return;
          default:
            throw _statusError(response.statusCode);
        }
        final expected = to != null ? to - from + 1 : (response.contentLength >= 0 ? response.contentLength : null);
        var received = 0;
        final raf = await file.open(mode: mode);
        try {
          await for (var chunk in response.timeout(config.stallTimeout)) {
            if (length != null && offset + chunk.length > length) chunk = chunk.sublist(0, length - offset);
            await limiter?.acquire(chunk.length);
            await raf.writeFrom(chunk);
            offset += chunk.length;
            received += chunk.length;
            _segmentReceived[index] = offset;
            _madeProgress = true;
            _meter.add(chunk.length);
            if (length != null && offset >= length) break;
          }
        } finally {
          await raf.close();
        }
        if (expected != null && received < expected && !(length != null && offset >= length)) {
          throw NetworkException('Connection closed early ($received of $expected bytes)');
        }
        if (length == null) return;
      } finally {
        _active.remove(request);
        request.abort();
      }
    }
  }

  Future<void> _finalize() async {
    final target = File(savePath);
    final count = state.segments.length;
    final File source;
    if (count == 1) {
      source = File(segmentPath(savePath, 0, 1));
    } else {
      onStatus?.call(const TransferStatus(TransferPhase.merging));
      source = File('$savePath.merging');
      final sink = source.openWrite();
      try {
        for (var i = 0; i < count; i++) {
          await sink.addStream(File(segmentPath(savePath, i, count)).openRead());
        }
        await sink.flush();
      } finally {
        await sink.close();
      }
    }
    final total = state.totalBytes;
    if (total != null && await source.length() != total) {
      throw const SourceChangedException('Downloaded size does not match the server size');
    }
    if (await target.exists()) await target.delete();
    await source.rename(savePath);
    if (count > 1) {
      for (var i = 0; i < count; i++) {
        await _deleteIfExists(File(segmentPath(savePath, i, count)));
      }
    }
    state.completed = true;
    onCheckpoint?.call(state.copy());
  }

  Future<(HttpClientRequest, HttpClientResponse)> _open(Map<String, String> extraHeaders) async {
    final request = await _client.getUrl(_url);
    _active.add(request);
    try {
      _checkStopped();
      request
        ..followRedirects = true
        ..maxRedirects = 10;
      request.headers.set(HttpHeaders.acceptEncodingHeader, 'identity');
      headers.forEach(request.headers.set);
      extraHeaders.forEach(request.headers.set);
      final response = await request.close().timeout(config.stallTimeout);
      return (request, response);
    } catch (_) {
      _active.remove(request);
      request.abort();
      rethrow;
    }
  }

  DownloadException _statusError(int status) {
    final canRefresh = refreshUrl != null;
    if (status == 403 || status == 410 || (status == 404 && canRefresh)) {
      return canRefresh
          ? LinkExpiredException('Link rejected with HTTP $status', status)
          : FatalDownloadException('Server refused the download (HTTP $status)', statusCode: status);
    }
    if (status == 408 || status == 429 || status >= 500) {
      return ServerException('Server error (HTTP $status)', status);
    }
    return FatalDownloadException('Unexpected server response (HTTP $status)', statusCode: status);
  }

  Future<void> _resetParts() async {
    await deleteFiles(savePath, state);
    state
      ..segments = []
      ..completed = false;
    _segmentReceived = [];
  }

  void _stop(StopReason reason) {
    if (!_running) return;
    if (_stopReason == null || reason == StopReason.canceled) _stopReason = reason;
    for (final request in _active.toList()) {
      request.abort();
    }
    retryNow();
  }

  void _checkStopped() {
    if (_stopReason != null) throw TransferStoppedException(_stopReason!);
  }

  Future<void> _sleep(Duration delay) async {
    final wake = _wake = Completer<void>();
    final timer = Timer(delay, () {
      if (!wake.isCompleted) wake.complete();
    });
    await wake.future;
    timer.cancel();
    _wake = null;
    _checkStopped();
  }

  void _emitProgress() => onProgress?.call(TransferProgress(
        receivedBytes: receivedBytes,
        totalBytes: state.totalBytes,
        bytesPerSecond: _meter.bytesPerSecond,
      ));

  static final _contentRange = RegExp(r'bytes\s+(\d+)-\d+/(\d+|\*)');

  /// Returns (start, total) of a `Content-Range` header; total is null when `*`.
  static (int, int?)? _parseContentRange(String? header) {
    final match = header == null ? null : _contentRange.firstMatch(header);
    if (match == null) return null;
    return (int.parse(match[1]!), int.tryParse(match[2]!));
  }

  static Future<void> _deleteIfExists(File file) async {
    if (await file.exists()) await file.delete();
  }
}

class _Attempt {
  bool aborted = false;
}
