import 'dart:io';

import 'package:path/path.dart' as p;

import '../engine/download_exceptions.dart';
import '../queue/download_task.dart';
import '../queue/queue_manager.dart';
import '../sources/media_info.dart';
import '../sources/youtube_resolver.dart';
import '../storage/file_naming.dart';
import 'ffmpeg_service.dart';

/// Request for one analyzed video or file in the chosen [format].
DownloadRequest mediaRequest(MediaInfo info, FormatChoice format, {required String folder, required String template}) {
  final isFile = info.provider == 'http';
  final name = renderFilename(isFile ? '{title}.{ext}' : template, {
    'title': info.title,
    'id': isFile ? null : info.id,
    'author': info.author,
    'quality': isFile ? null : format.label,
    'ext': format.extension,
  });
  return DownloadRequest(
    url: info.url,
    title: info.title,
    savePath: p.join(folder, name),
    source: isFile
        ? {'provider': 'http', 'url': info.url}
        : {'provider': 'youtube', 'videoId': info.id, 'format': format.toJson()},
  );
}

/// Requests for every entry of [playlist]; each format is picked from [quality] when it starts.
///
/// Files go to a folder named after the playlist unless [template] places them itself.
List<DownloadRequest> playlistRequests(
  PlaylistInfo playlist, {
  required String folder,
  required String template,
  String quality = 'best',
  bool audioOnly = false,
}) {
  final base = template.contains('{playlist}') ? folder : p.join(folder, sanitizeFilename(playlist.title));
  final width = '${playlist.entries.length}'.length;
  return [
    for (final (i, entry) in playlist.entries.indexed)
      DownloadRequest(
        url: 'https://www.youtube.com/watch?v=${entry.videoId}',
        title: entry.title,
        savePath: p.join(
          base,
          renderFilename(template, {
            'title': entry.title,
            'id': entry.videoId,
            'author': entry.author,
            'quality': audioOnly ? 'audio' : (quality == 'best' ? null : quality),
            'ext': audioOnly ? 'm4a' : 'mp4',
            'playlist': playlist.title,
            'index': '${i + 1}'.padLeft(width, '0'),
          }),
        ),
        groupId: playlist.id,
        groupTitle: playlist.title,
        source: {'provider': 'youtube', 'videoId': entry.videoId, 'quality': quality, 'audioOnly': audioOnly},
      ),
  ];
}

/// [TaskRunner] for every provider: resolves fresh links, downloads the streams and merges them.
class MediaDownloader {
  MediaDownloader({required this.youtube, required this.ffmpeg});

  final YouTubeResolver youtube;
  final FfmpegService ffmpeg;

  Future<void> call(DownloadTask task, TaskRun run) async {
    final source = task.source;
    if (source['provider'] != 'youtube') {
      return run.download(url: Uri.parse(source['url'] as String? ?? task.url), savePath: task.savePath);
    }
    final videoId = source['videoId'] as String;
    final canMerge = await ffmpeg.locate() != null;
    final format = await _unlessStopped(
      run,
      youtube.resolveFormat(source, canMerge: canMerge, extension: p.extension(task.savePath).replaceFirst('.', '')),
    );
    Future<Uri> Function() refresh(MediaStream stream) => () => youtube.streamUrl(videoId, stream.id);

    if (!format.needsMerge) {
      final stream = format.video ?? format.audio!;
      return run.download(url: stream.url!, savePath: task.savePath, refreshUrl: refresh(stream));
    }
    if (!canMerge) {
      throw const FatalDownloadException(
          'ffmpeg is needed to merge HD video and audio. Install it or pick a format that includes audio.');
    }
    final video = format.video!, audio = format.audio!;
    final videoPath = '${task.savePath}.video.${video.container}';
    final audioPath = '${task.savePath}.audio.${audio.container}';
    await run.download(url: video.url!, savePath: videoPath, refreshUrl: refresh(video));
    await run.download(url: audio.url!, savePath: audioPath, refreshUrl: refresh(audio));
    run.setStatus(TaskStatus.processing);
    await ffmpeg.merge(video: videoPath, audio: audioPath, output: task.savePath, cancel: run.whenStopped);
    for (final path in [videoPath, audioPath]) {
      try {
        await File(path).delete();
      } on FileSystemException {
        // Leftover streams only waste space.
      }
    }
  }

  static Future<T> _unlessStopped<T>(TaskRun run, Future<T> work) => Future.any([
        work,
        run.whenStopped.then<T>((_) => throw TransferStoppedException(run.stopReason!)),
      ]);
}
