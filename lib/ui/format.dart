import 'package:mediaflow_core/mediaflow_core.dart';

String formatBytes(int? bytes) {
  if (bytes == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  var value = bytes.toDouble();
  var unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return '${value.toStringAsFixed(unit == 0 || value >= 100 ? 0 : 1)} ${units[unit]}';
}

String formatSpeed(double bytesPerSecond) => '${formatBytes(bytesPerSecond.round())}/s';

/// `m:ss` or `h:mm:ss`.
String formatDuration(Duration? duration) {
  if (duration == null) return '—';
  final h = duration.inHours;
  final m = duration.inMinutes.remainder(60);
  final s = duration.inSeconds.remainder(60).toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$s' : '$m:$s';
}

/// Remaining time at the current speed, or null when unknown.
Duration? estimateRemaining(DownloadTask task) {
  final total = task.totalBytes;
  if (total == null || task.bytesPerSecond <= 0) return null;
  return Duration(seconds: ((total - task.receivedBytes) / task.bytesPerSecond).ceil());
}

String statusLabel(TaskStatus status) => switch (status) {
  TaskStatus.queued => 'Queued',
  TaskStatus.downloading => 'Downloading',
  TaskStatus.waitingForNetwork => 'Waiting for network',
  TaskStatus.retrying => 'Retrying',
  TaskStatus.processing => 'Processing',
  TaskStatus.paused => 'Paused',
  TaskStatus.completed => 'Completed',
  TaskStatus.failed => 'Failed',
  TaskStatus.canceled => 'Canceled',
};
