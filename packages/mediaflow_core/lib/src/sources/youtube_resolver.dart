import 'package:http/http.dart' as http;
import 'package:youtube_explode_dart/youtube_explode_dart.dart' as yt;

import '../engine/download_exceptions.dart';
import 'media_info.dart';

/// Reads video, playlist and stream information from YouTube.
///
/// Stream links expire after a few hours, so a task stores only the chosen
/// stream ids and resolves fresh links with [resolveFormat] and [streamUrl].
class YouTubeResolver {
  YouTubeResolver([yt.YoutubeExplode? client]) : _yt = client ?? yt.YoutubeExplode();

  final yt.YoutubeExplode _yt;

  Future<MediaInfo> analyzeVideo(String videoId, {required bool canMerge}) => _guard(() async {
        final video = await _yt.videos.get(videoId);
        return MediaInfo(
          id: video.id.value,
          provider: 'youtube',
          url: video.url,
          title: video.title,
          author: video.author,
          duration: video.duration,
          thumbnailUrl: video.thumbnails.highResUrl,
          formats: buildFormatChoices(await streams(videoId), canMerge: canMerge),
        );
      });

  Future<PlaylistInfo> analyzePlaylist(String playlistId) => _guard(() async {
        final playlist = await _yt.playlists.get(playlistId);
        final videos = await _yt.playlists.getVideos(playlistId).toList();
        return PlaylistInfo(
          id: playlist.id.value,
          url: playlist.url,
          title: playlist.title,
          author: playlist.author,
          entries: [
            for (final v in videos)
              PlaylistEntry(videoId: v.id.value, title: v.title, author: v.author, duration: v.duration),
          ],
        );
      });

  /// Current progressive streams of a video, with fresh download links.
  Future<List<MediaStream>> streams(String videoId) => _guard(() async {
        final manifest = await _yt.videos.streams.getManifest(videoId);
        return [
          for (final s in manifest.streams)
            // Fragmented and HLS streams cannot be fetched with byte ranges; dubbed audio tracks are skipped.
            if (s.fragments.isEmpty &&
                s.container != yt.StreamContainer.m3u8 &&
                !(s is yt.AudioOnlyStreamInfo && s.audioTrack != null && !s.audioTrack!.audioIsDefault))
              _toStream(s),
        ];
      });

  /// Fresh links for a task's `source`: its stored format, or one picked from its `quality` preset.
  Future<FormatChoice> resolveFormat(Map<String, dynamic> source, {required bool canMerge, String? extension}) async {
    final current = await streams(source['videoId'] as String);
    final stored = source['format'] == null ? null : FormatChoice.fromJson(source['format'] as Map<String, dynamic>);
    if (stored != null) {
      MediaStream? find(MediaStream? s) => s == null ? null : current.where((c) => c.id == s.id).firstOrNull;
      final video = find(stored.video), audio = find(stored.audio);
      if ((stored.video == null || video != null) && (stored.audio == null || audio != null)) {
        return stored.withStreams(video: video, audio: audio);
      }
    }
    final formats = buildFormatChoices(current, canMerge: canMerge);
    final picked = pickFormat(
      formats,
      quality: stored?.height != null ? '${stored!.height}p' : source['quality'] as String? ?? 'best',
      audioOnly: stored?.isAudioOnly ?? source['audioOnly'] as bool? ?? false,
      extension: extension,
    );
    if (picked == null) throw const FatalDownloadException('This video has no downloadable formats');
    return picked;
  }

  /// A fresh link for one stream; used when the current link expires mid-download.
  Future<Uri> streamUrl(String videoId, String streamId) async {
    final stream = (await streams(videoId)).where((s) => s.id == streamId).firstOrNull;
    if (stream == null) throw const FatalDownloadException('The selected format is no longer available');
    return stream.url!;
  }

  void close() => _yt.close();

  static MediaStream _toStream(yt.StreamInfo s) {
    final isAudio = s is yt.AudioOnlyStreamInfo;
    return MediaStream(
      id: '${s.tag}',
      kind: switch (s) {
        yt.MuxedStreamInfo() => StreamKind.muxed,
        yt.VideoOnlyStreamInfo() => StreamKind.video,
        _ => StreamKind.audio,
      },
      container: isAudio && s.container == yt.StreamContainer.mp4 ? 'm4a' : s.container.name,
      codec: switch (s) {
        yt.VideoStreamInfo() => s.videoCodec,
        yt.AudioStreamInfo() => s.audioCodec,
        _ => '',
      },
      height: s is yt.VideoStreamInfo ? s.videoResolution.height : null,
      bitrate: s.bitrate.bitsPerSecond,
      sizeBytes: s.size.totalBytes,
      url: s.url,
    );
  }

  /// Maps library and transport errors to the engine's failure classes.
  static Future<T> _guard<T>(Future<T> Function() body) async {
    try {
      return await body();
    } on yt.RequestLimitExceededException catch (e) {
      throw ServerException(e.message, 429);
    } on yt.TransientFailureException catch (e) {
      throw ServerException(e.message);
    } on yt.YoutubeExplodeException catch (e) {
      throw FatalDownloadException(e.message);
    } on http.ClientException catch (e) {
      throw NetworkException(e.message);
    } on ArgumentError catch (e) {
      throw FatalDownloadException('Invalid YouTube id: ${e.message}');
    }
  }
}
