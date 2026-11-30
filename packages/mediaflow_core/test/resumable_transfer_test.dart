import 'dart:async';
import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:test/test.dart';

import 'support/fake_media_server.dart';

const _size = 1024 * 1024;

void main() {
  late FakeMediaServer server;
  late Directory dir;
  late String savePath;

  const fast = TransferConfig(
    chunkSize: 128 * 1024,
    minSegmentSize: 64 * 1024,
    baseBackoff: Duration(milliseconds: 10),
    maxBackoff: Duration(milliseconds: 50),
    maxNetworkBackoff: Duration(milliseconds: 50),
    stallTimeout: Duration(seconds: 5),
    progressInterval: Duration(milliseconds: 20),
  );

  setUp(() async {
    server = FakeMediaServer(randomBytes(_size));
    await server.start();
    dir = await Directory.systemTemp.createTemp('mediaflow_test');
    savePath = '${dir.path}${Platform.pathSeparator}video.mp4';
  });

  tearDown(() async {
    await server.close();
    await dir.delete(recursive: true);
  });

  Future<void> expectCompleteFile([List<int>? expected]) async {
    expect(await File(savePath).readAsBytes(), expected ?? server.payload);
    final leftovers = dir.listSync().map((e) => e.path).where((p) => p != savePath);
    expect(leftovers, isEmpty, reason: 'temporary part files must be cleaned up');
  }

  List<int> rangeStarts() => [
        for (final r in server.requestedRanges.skip(1))
          if (r != null && r != 'bytes=0-0') int.parse(RegExp(r'bytes=(\d+)-').firstMatch(r)![1]!),
      ];

  test('downloads in chunked ranged requests', () async {
    final transfer = ResumableTransfer(url: server.url, savePath: savePath, config: fast);
    await transfer.run();
    await expectCompleteFile();
    expect(transfer.state.completed, isTrue);
    expect(rangeStarts(), [for (var i = 0; i < _size; i += 128 * 1024) i]);
  });

  test('downloads with parallel segments and merges them', () async {
    final transfer = ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: const TransferConfig(connections: 4, chunkSize: 0, minSegmentSize: 64 * 1024),
    );
    await transfer.run();
    await expectCompleteFile();
    expect(rangeStarts().toSet(), {0, _size ~/ 4, _size ~/ 2, 3 * _size ~/ 4});
  });

  test('resumes after repeated connection drops without restarting', () async {
    server
      ..dropAfterBytes = 50 * 1024
      ..dropsRemaining = 6;
    final phases = <TransferPhase>[];
    final transfer = ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: fast,
      onStatus: (s) => phases.add(s.phase),
    );
    await transfer.run();
    await expectCompleteFile();
    expect(phases, contains(TransferPhase.waitingForNetwork));
    final starts = rangeStarts();
    for (var i = 1; i < starts.length; i++) {
      expect(starts[i], greaterThan(starts[i - 1]), reason: 'offsets must only move forward');
    }
  });

  test('pauses, keeps the part file and resumes from it after a restart', () async {
    server.chunkDelay = const Duration(milliseconds: 5);
    final checkpoints = <TransferState>[];
    late ResumableTransfer first;
    first = ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: fast,
      onCheckpoint: checkpoints.add,
      onProgress: (p) {
        if (p.receivedBytes > 200 * 1024) first.pause();
      },
    );
    await expectLater(
      first.run(),
      throwsA(isA<TransferStoppedException>().having((e) => e.reason, 'reason', StopReason.paused)),
    );
    final partLength = await File('$savePath.part').length();
    expect(partLength, greaterThan(0));

    // Simulate an app restart: only the persisted JSON state survives.
    server
      ..chunkDelay = null
      ..requestedRanges.clear();
    final saved = TransferState.fromJson(checkpoints.last.toJson());
    final second = ResumableTransfer(url: server.url, savePath: savePath, state: saved, config: fast);
    await second.run();
    await expectCompleteFile();
    expect(rangeStarts().first, partLength);
  });

  test('refreshes an expired link and continues at the same offset', () async {
    server
      ..validToken = 'old'
      ..chunkDelay = const Duration(milliseconds: 2);
    var refreshes = 0;
    final transfer = ResumableTransfer(
      url: server.urlWithToken('old'),
      savePath: savePath,
      config: fast,
      refreshUrl: () async {
        refreshes++;
        return server.urlWithToken('new');
      },
      onProgress: (p) {
        if (p.receivedBytes >= 256 * 1024) server.validToken = 'new';
      },
    );
    await transfer.run();
    await expectCompleteFile();
    expect(refreshes, 1);
    expect(server.requestedTokens.last, 'new');
    expect(rangeStarts().where((s) => s == 0), hasLength(1), reason: 'must not restart from zero');
  });

  test('discards stale parts when the remote file changed', () async {
    server
      ..etag = '"v1"'
      ..chunkDelay = const Duration(milliseconds: 5);
    final checkpoints = <TransferState>[];
    late ResumableTransfer first;
    first = ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: fast,
      onCheckpoint: checkpoints.add,
      onProgress: (p) {
        if (p.receivedBytes > 100 * 1024) first.pause();
      },
    );
    await expectLater(first.run(), throwsA(isA<TransferStoppedException>()));

    final updated = randomBytes(_size, seed: 99);
    server
      ..payload = updated
      ..etag = '"v2"'
      ..chunkDelay = null;
    await ResumableTransfer(url: server.url, savePath: savePath, state: checkpoints.last, config: fast).run();
    await expectCompleteFile(updated);
  });

  test('restarts from zero when the server has no range support', () async {
    server
      ..supportRanges = false
      ..dropAfterBytes = 300 * 1024
      ..dropsRemaining = 1;
    await ResumableTransfer(url: server.url, savePath: savePath, config: fast).run();
    await expectCompleteFile();
  });

  test('drops a stalled connection and resumes', () async {
    server
      ..stallAfterBytes = 40 * 1024
      ..stallsRemaining = 1;
    const config = TransferConfig(
      chunkSize: 0,
      stallTimeout: Duration(milliseconds: 300),
      baseBackoff: Duration(milliseconds: 10),
      maxNetworkBackoff: Duration(milliseconds: 20),
    );
    await ResumableTransfer(url: server.url, savePath: savePath, config: config).run();
    await expectCompleteFile();
    expect(rangeStarts().last, 40 * 1024);
  });

  test('retries server errors, then gives up after maxRetries', () async {
    server
      ..failStatus = 503
      ..failRemaining = 2;
    await ResumableTransfer(url: server.url, savePath: savePath, config: fast).run();
    await expectCompleteFile();

    server.failRemaining = 100;
    await expectLater(
      ResumableTransfer(url: server.url, savePath: '$savePath.2', config: fast).run(),
      throwsA(isA<ServerException>()),
    );
  });

  test('fails fast on 404 when the link cannot be refreshed', () async {
    server
      ..failStatus = 404
      ..failRemaining = 100;
    await expectLater(
      ResumableTransfer(url: server.url, savePath: savePath, config: fast).run(),
      throwsA(isA<FatalDownloadException>()),
    );
  });

  test('cancel deletes the part files', () async {
    server.chunkDelay = const Duration(milliseconds: 5);
    late ResumableTransfer transfer;
    transfer = ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: fast.copyWithConnections(2),
      onProgress: (p) {
        if (p.receivedBytes > 100 * 1024) transfer.cancel();
      },
    );
    await expectLater(
      transfer.run(),
      throwsA(isA<TransferStoppedException>().having((e) => e.reason, 'reason', StopReason.canceled)),
    );
    expect(dir.listSync(), isEmpty);
  });

  test('retryNow skips a long network backoff', () async {
    server
      ..dropAfterBytes = 10 * 1024
      ..dropsRemaining = 1;
    late ResumableTransfer transfer;
    transfer = ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: const TransferConfig(baseBackoff: Duration(seconds: 20), maxNetworkBackoff: Duration(seconds: 20)),
      onStatus: (s) {
        if (s.phase == TransferPhase.waitingForNetwork) scheduleMicrotask(transfer.retryNow);
      },
    );
    await transfer.run().timeout(const Duration(seconds: 5));
    await expectCompleteFile();
  });

  test('bandwidth limiter caps throughput', () async {
    final watch = Stopwatch()..start();
    await ResumableTransfer(
      url: server.url,
      savePath: savePath,
      config: fast,
      limiter: BandwidthLimiter(2 * 1024 * 1024),
    ).run();
    await expectCompleteFile();
    // 1 MiB at 2 MiB/s with an empty bucket takes about half a second.
    expect(watch.elapsedMilliseconds, greaterThan(350));
  });
}

extension on TransferConfig {
  TransferConfig copyWithConnections(int connections) => TransferConfig(
        connections: connections,
        chunkSize: chunkSize,
        minSegmentSize: minSegmentSize,
        baseBackoff: baseBackoff,
        maxBackoff: maxBackoff,
        maxNetworkBackoff: maxNetworkBackoff,
        stallTimeout: stallTimeout,
        progressInterval: progressInterval,
      );
}
