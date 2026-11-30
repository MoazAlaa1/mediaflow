/// `muxed` is a complete file (video with audio, or any direct download).
enum StreamKind { muxed, video, audio }

/// One downloadable stream of a source.
class MediaStream {
  const MediaStream({
    required this.id,
    required this.kind,
    required this.container,
    this.codec = '',
    this.height,
    this.bitrate = 0,
    this.sizeBytes,
    this.url,
  });

  factory MediaStream.fromJson(Map<String, dynamic> json) => MediaStream(
        id: json['id'] as String,
        kind: StreamKind.values.byName(json['kind'] as String),
        container: json['container'] as String,
        codec: json['codec'] as String? ?? '',
        height: json['height'] as int?,
        bitrate: json['bitrate'] as int? ?? 0,
        sizeBytes: json['sizeBytes'] as int?,
      );

  /// Stable id within the source (the itag for YouTube), used to find the stream again.
  final String id;
  final StreamKind kind;

  /// File extension the stream is saved with, e.g. `mp4`, `webm`, `m4a`.
  final String container;
  final String codec;
  final int? height;

  /// Bits per second.
  final int bitrate;
  final int? sizeBytes;

  /// Download link; short-lived for YouTube, so not persisted.
  final Uri? url;

  Map<String, dynamic> toJson() => {
        'id': id,
        'kind': kind.name,
        'container': container,
        if (codec.isNotEmpty) 'codec': codec,
        if (height != null) 'height': height,
        if (bitrate > 0) 'bitrate': bitrate,
        if (sizeBytes != null) 'sizeBytes': sizeBytes,
      };
}

/// A format the user can pick: one stream, or a video-only and an audio-only stream merged with ffmpeg.
class FormatChoice {
  const FormatChoice({required this.label, required this.extension, this.video, this.audio})
      : assert(video != null || audio != null);

  factory FormatChoice.fromJson(Map<String, dynamic> json) => FormatChoice(
        label: json['label'] as String,
        extension: json['extension'] as String,
        video: json['video'] == null ? null : MediaStream.fromJson(json['video'] as Map<String, dynamic>),
        audio: json['audio'] == null ? null : MediaStream.fromJson(json['audio'] as Map<String, dynamic>),
      );

  /// Short quality name, e.g. `1080p` or `Audio 128 kbps`.
  final String label;

  /// Extension of the final file.
  final String extension;

  /// Muxed or video-only stream.
  final MediaStream? video;
  final MediaStream? audio;

  bool get needsMerge => video != null && audio != null;
  bool get isAudioOnly => video == null;
  bool get hasAudio => audio != null || video?.kind == StreamKind.muxed;
  int? get height => video?.height;

  int? get sizeBytes {
    final sizes = [video?.sizeBytes, audio?.sizeBytes].where((s) => s != null);
    final streams = [video, audio].where((s) => s != null).length;
    return sizes.length == streams ? sizes.fold<int>(0, (a, b) => a + b!) : null;
  }

  FormatChoice withStreams({MediaStream? video, MediaStream? audio}) =>
      FormatChoice(label: label, extension: extension, video: video, audio: audio);

  Map<String, dynamic> toJson() => {
        'label': label,
        'extension': extension,
        if (video != null) 'video': video!.toJson(),
        if (audio != null) 'audio': audio!.toJson(),
      };
}

class MediaInfo {
  const MediaInfo({
    required this.id,
    required this.provider,
    required this.url,
    required this.title,
    required this.formats,
    this.author,
    this.duration,
    this.thumbnailUrl,
  });

  /// Video id for YouTube; the link for direct files.
  final String id;

  /// `youtube` or `http`.
  final String provider;
  final String url;
  final String title;

  /// Best first: video formats by height, then audio-only formats.
  final List<FormatChoice> formats;
  final String? author;
  final Duration? duration;
  final String? thumbnailUrl;
}

class PlaylistEntry {
  const PlaylistEntry({required this.videoId, required this.title, this.author, this.duration});

  final String videoId;
  final String title;
  final String? author;
  final Duration? duration;
}

class PlaylistInfo {
  const PlaylistInfo({required this.id, required this.url, required this.title, required this.entries, this.author});

  final String id;
  final String url;
  final String title;
  final String? author;
  final List<PlaylistEntry> entries;
}

/// Lists the formats worth offering, best first.
///
/// With [canMerge] every video height pairs the best video-only stream with
/// matching audio; otherwise muxed streams, video-only streams (no audio) and
/// audio-only streams are offered as they are.
List<FormatChoice> buildFormatChoices(Iterable<MediaStream> streams, {required bool canMerge}) {
  int rank(MediaStream a, MediaStream b) {
    final byHeight = (b.height ?? 0).compareTo(a.height ?? 0);
    if (byHeight != 0) return byHeight;
    // At equal height prefer the most compatible file: MP4, then H.264.
    final byContainer = (b.container == 'mp4' ? 1 : 0).compareTo(a.container == 'mp4' ? 1 : 0);
    if (byContainer != 0) return byContainer;
    final byCodec = (b.codec.startsWith('avc1') ? 1 : 0).compareTo(a.codec.startsWith('avc1') ? 1 : 0);
    return byCodec != 0 ? byCodec : b.bitrate.compareTo(a.bitrate);
  }

  final audio = streams.where((s) => s.kind == StreamKind.audio).toList()
    ..sort((a, b) => b.bitrate.compareTo(a.bitrate));
  final bestAudio = {
    for (final ext in ['m4a', 'webm']) ext: audio.where((s) => s.container == ext).firstOrNull,
  };
  final videoChoices = <FormatChoice>[];
  final heights = <int>{};

  void offer(Iterable<MediaStream> candidates, FormatChoice? Function(MediaStream stream) choose) {
    for (final stream in candidates.toList()..sort(rank)) {
      final height = stream.height;
      if (height == null || heights.contains(height)) continue;
      final choice = choose(stream);
      if (choice == null) continue;
      heights.add(height);
      videoChoices.add(choice);
    }
  }

  final videoOnly = streams.where((s) => s.kind == StreamKind.video);
  if (canMerge && audio.isNotEmpty) {
    offer(videoOnly, (v) {
      final a = (v.container == 'mp4' ? bestAudio['m4a'] : bestAudio['webm']) ?? audio.first;
      final ext = v.container == 'mp4' && a.container == 'm4a'
          ? 'mp4'
          : (v.container == 'webm' && a.container == 'webm' ? 'webm' : 'mkv');
      return FormatChoice(label: '${v.height}p', extension: ext, video: v, audio: a);
    });
  }
  offer(streams.where((s) => s.kind == StreamKind.muxed),
      (m) => FormatChoice(label: '${m.height}p', extension: m.container, video: m));
  if (!canMerge) {
    offer(videoOnly, (v) => FormatChoice(label: '${v.height}p (no audio)', extension: v.container, video: v));
  }
  videoChoices.sort((a, b) => (b.height ?? 0).compareTo(a.height ?? 0));
  return [
    ...videoChoices,
    for (final a in bestAudio.values)
      if (a != null) FormatChoice(label: 'Audio ${(a.bitrate / 1000).round()} kbps', extension: a.container, audio: a),
  ];
}

/// Picks the default format for a preset such as `best` or `720p` (see `qualityPresets`).
///
/// Video formats with audio win over video-only ones; [extension] breaks ties at the chosen height.
FormatChoice? pickFormat(List<FormatChoice> formats,
    {String quality = 'best', bool audioOnly = false, String? extension}) {
  final audio = formats.where((f) => f.isAudioOnly).toList();
  if (audioOnly) return audio.where((f) => f.extension == extension).firstOrNull ?? audio.firstOrNull;
  final videos = formats.where((f) => !f.isAudioOnly).toList();
  final pool = videos.any((f) => f.hasAudio) ? videos.where((f) => f.hasAudio).toList() : videos;
  if (pool.isEmpty) return audio.firstOrNull;
  final maxHeight = int.tryParse(quality.replaceAll('p', ''));
  final fitting = pool.where((f) => maxHeight == null || (f.height ?? 0) <= maxHeight).toList();
  final candidates = fitting.isNotEmpty ? fitting : [pool.last];
  final top = candidates.first.height;
  return candidates.where((f) => f.height == top && f.extension == extension).firstOrNull ?? candidates.first;
}
