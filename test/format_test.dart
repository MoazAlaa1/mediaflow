import 'package:flutter_test/flutter_test.dart';
import 'package:mediaflow/ui/format.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

DownloadTask _task({int received = 0, int? total, double speed = 0}) => DownloadTask(
  id: '1',
  url: 'https://example.com/a.mp4',
  title: 'a',
  savePath: '/tmp/a.mp4',
  receivedBytes: received,
  totalBytes: total,
  bytesPerSecond: speed,
);

void main() {
  group('formatBytes', () {
    test('null, zero and small values', () {
      expect(formatBytes(null), '—');
      expect(formatBytes(0), '0 B');
      expect(formatBytes(1023), '1023 B');
    });

    test('scales to larger units', () {
      expect(formatBytes(1536), '1.5 KB');
      expect(formatBytes(1024 * 1024), '1.0 MB');
      expect(formatBytes(5 * 1024 * 1024 * 1024), '5.0 GB');
    });
  });

  test('formatSpeed appends /s', () {
    expect(formatSpeed(1536), '1.5 KB/s');
    expect(formatSpeed(0), '0 B/s');
  });

  group('formatDuration', () {
    test('null', () => expect(formatDuration(null), '—'));
    test('m:ss', () {
      expect(formatDuration(const Duration(seconds: 5)), '0:05');
      expect(formatDuration(const Duration(minutes: 3, seconds: 7)), '3:07');
    });
    test('h:mm:ss', () {
      expect(formatDuration(const Duration(hours: 1, minutes: 2, seconds: 3)), '1:02:03');
    });
  });

  test('statusLabel covers every status', () {
    expect(statusLabel(TaskStatus.queued), 'Queued');
    expect(statusLabel(TaskStatus.downloading), 'Downloading');
    expect(statusLabel(TaskStatus.waitingForNetwork), 'Waiting for network');
    expect(statusLabel(TaskStatus.retrying), 'Retrying');
    expect(statusLabel(TaskStatus.processing), 'Processing');
    expect(statusLabel(TaskStatus.paused), 'Paused');
    expect(statusLabel(TaskStatus.completed), 'Completed');
    expect(statusLabel(TaskStatus.failed), 'Failed');
    expect(statusLabel(TaskStatus.canceled), 'Canceled');
  });

  group('estimateRemaining', () {
    test('null when size or speed unknown', () {
      expect(estimateRemaining(_task(speed: 100)), isNull);
      expect(estimateRemaining(_task(total: 1000)), isNull);
    });

    test('rounds remaining seconds up', () {
      expect(estimateRemaining(_task(received: 500, total: 1000, speed: 100)), const Duration(seconds: 5));
      expect(estimateRemaining(_task(received: 0, total: 1001, speed: 100)), const Duration(seconds: 11));
    });
  });
}
