import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;

/// Path of a usable ffmpeg, or null so tests that need it can be skipped.
Future<String?> findFfmpeg() => FfmpegService().locate();

/// Writes a one-second video-only MP4 and audio-only M4A into [dir] with ffmpeg's built-in encoders.
Future<(String video, String audio)> makeStreamFixtures(String ffmpeg, String dir) async {
  final video = p.join(dir, 'fixture_video.mp4');
  final audio = p.join(dir, 'fixture_audio.m4a');
  for (final args in [
    ['-f', 'lavfi', '-i', 'testsrc=duration=1:size=160x120:rate=10', '-c:v', 'mpeg4', '-an', video],
    ['-f', 'lavfi', '-i', 'sine=duration=1', '-c:a', 'aac', '-vn', audio],
  ]) {
    final result = await Process.run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
    if (result.exitCode != 0) throw StateError('ffmpeg fixture failed: ${result.stderr}');
  }
  return (video, audio);
}

/// Codec types of the streams in [file], e.g. `[video, audio]`.
Future<List<String>> streamTypes(String ffmpeg, String file) async {
  final ffprobe = p.join(p.dirname(ffmpeg), Platform.isWindows ? 'ffprobe.exe' : 'ffprobe');
  final result =
      await Process.run(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', file]);
  return [
    for (final line in (result.stdout as String).split('\n'))
      if (line.trim().isNotEmpty) line.trim()
  ];
}
