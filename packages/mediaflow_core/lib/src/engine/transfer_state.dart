/// A byte range of the remote resource downloaded into its own part file.
class TransferSegment {
  const TransferSegment({required this.start, this.end});

  factory TransferSegment.fromJson(Map<String, dynamic> json) =>
      TransferSegment(start: json['start'] as int, end: json['end'] as int?);

  final int start;

  /// Inclusive end offset, or null when the resource length is unknown.
  final int? end;

  int? get length => end == null ? null : end! - start + 1;

  Map<String, dynamic> toJson() => {'start': start, if (end != null) 'end': end};
}

/// Persistent state of one URL -> file transfer.
///
/// The number of bytes already downloaded is not stored here: the length of
/// each part file on disk is the source of truth, so a crash can never leave
/// the recorded offset ahead of the data actually written.
class TransferState {
  TransferState({
    this.totalBytes,
    this.etag,
    this.lastModified,
    this.rangeSupported = false,
    List<TransferSegment>? segments,
    this.completed = false,
  }) : segments = segments ?? [];

  factory TransferState.fromJson(Map<String, dynamic> json) => TransferState(
        totalBytes: json['totalBytes'] as int?,
        etag: json['etag'] as String?,
        lastModified: json['lastModified'] as String?,
        rangeSupported: json['rangeSupported'] as bool? ?? false,
        segments: [
          for (final s in (json['segments'] as List<dynamic>? ?? const []))
            TransferSegment.fromJson(s as Map<String, dynamic>),
        ],
        completed: json['completed'] as bool? ?? false,
      );

  int? totalBytes;
  String? etag;
  String? lastModified;
  bool rangeSupported;
  List<TransferSegment> segments;
  bool completed;

  TransferState copy() => TransferState.fromJson(toJson());

  Map<String, dynamic> toJson() => {
        if (totalBytes != null) 'totalBytes': totalBytes,
        if (etag != null) 'etag': etag,
        if (lastModified != null) 'lastModified': lastModified,
        'rangeSupported': rangeSupported,
        'segments': [for (final s in segments) s.toJson()],
        'completed': completed,
      };
}

/// Path of the part file holding segment [index] of [count] for [savePath].
String segmentPath(String savePath, int index, int count) =>
    count <= 1 ? '$savePath.part' : '$savePath.part$index';
