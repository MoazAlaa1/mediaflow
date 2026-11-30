import '../engine/transfer_state.dart';

enum TaskStatus {
  queued,
  downloading,
  waitingForNetwork,
  retrying,
  processing,
  paused,
  completed,
  failed,
  canceled;

  bool get isFinished => this == completed || this == failed || this == canceled;
}

/// What the app asks the queue to download.
class DownloadRequest {
  const DownloadRequest({
    required this.url,
    required this.title,
    required this.savePath,
    this.groupId,
    this.groupTitle,
    this.source = const {},
  });

  /// The link the user entered (video page or direct file).
  final String url;
  final String title;

  /// Final file path before the collision policy is applied.
  final String savePath;

  /// Tasks sharing a group (a playlist) are scheduled fairly against other groups.
  final String? groupId;
  final String? groupTitle;

  /// Resolver data needed to (re)resolve the streams, e.g. video id and chosen format. Must be JSON.
  final Map<String, dynamic> source;
}

/// One queued download and everything needed to resume it after a restart.
class DownloadTask {
  DownloadTask({
    required this.id,
    required this.url,
    required this.title,
    required this.savePath,
    this.groupId,
    this.groupTitle,
    this.source = const {},
    this.status = TaskStatus.queued,
    this.error,
    this.attempts = 0,
    this.retryAt,
    this.receivedBytes = 0,
    this.totalBytes,
    this.bytesPerSecond = 0,
    Map<String, TransferState>? transfers,
    DateTime? createdAt,
    this.completedAt,
  })  : transfers = transfers ?? {},
        createdAt = createdAt ?? DateTime.now();

  factory DownloadTask.fromJson(Map<String, dynamic> json) => DownloadTask(
        id: json['id'] as String,
        url: json['url'] as String,
        title: json['title'] as String,
        savePath: json['savePath'] as String,
        groupId: json['groupId'] as String?,
        groupTitle: json['groupTitle'] as String?,
        source: json['source'] as Map<String, dynamic>? ?? const {},
        status: TaskStatus.values.asNameMap()[json['status']] ?? TaskStatus.queued,
        error: json['error'] as String?,
        attempts: json['attempts'] as int? ?? 0,
        retryAt: _date(json['retryAt']),
        receivedBytes: json['receivedBytes'] as int? ?? 0,
        totalBytes: json['totalBytes'] as int?,
        transfers: {
          for (final MapEntry(:key, :value) in (json['transfers'] as Map<String, dynamic>? ?? const {}).entries)
            key: TransferState.fromJson(value as Map<String, dynamic>),
        },
        createdAt: _date(json['createdAt']),
        completedAt: _date(json['completedAt']),
      );

  final String id;
  final String url;
  final String title;
  final String savePath;
  final String? groupId;
  final String? groupTitle;
  final Map<String, dynamic> source;
  TaskStatus status;

  /// Last failure, or why the task is waiting to retry.
  String? error;

  /// Automatic restarts since the task last made progress.
  int attempts;

  /// When a waiting task retries next.
  DateTime? retryAt;
  int receivedBytes;
  int? totalBytes;

  /// Current speed; not persisted.
  double bytesPerSecond;

  /// Resume state of each stream, keyed by the stream's save path.
  final Map<String, TransferState> transfers;
  final DateTime createdAt;
  DateTime? completedAt;

  String get groupKey => groupId ?? id;

  double? get fraction =>
      totalBytes == null || totalBytes == 0 ? null : (receivedBytes / totalBytes!).clamp(0, 1).toDouble();

  /// Snapshot for listeners. Transfer states are replaced, never mutated, so they are shared.
  DownloadTask copy() => DownloadTask(
        id: id,
        url: url,
        title: title,
        savePath: savePath,
        groupId: groupId,
        groupTitle: groupTitle,
        source: source,
        status: status,
        error: error,
        attempts: attempts,
        retryAt: retryAt,
        receivedBytes: receivedBytes,
        totalBytes: totalBytes,
        bytesPerSecond: bytesPerSecond,
        transfers: Map.of(transfers),
        createdAt: createdAt,
        completedAt: completedAt,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'url': url,
        'title': title,
        'savePath': savePath,
        if (groupId != null) 'groupId': groupId,
        if (groupTitle != null) 'groupTitle': groupTitle,
        if (source.isNotEmpty) 'source': source,
        'status': status.name,
        if (error != null) 'error': error,
        if (attempts > 0) 'attempts': attempts,
        if (retryAt != null) 'retryAt': retryAt!.toIso8601String(),
        'receivedBytes': receivedBytes,
        if (totalBytes != null) 'totalBytes': totalBytes,
        if (transfers.isNotEmpty) 'transfers': {for (final e in transfers.entries) e.key: e.value.toJson()},
        'createdAt': createdAt.toIso8601String(),
        if (completedAt != null) 'completedAt': completedAt!.toIso8601String(),
      };

  static DateTime? _date(Object? value) => value is String ? DateTime.tryParse(value) : null;
}
