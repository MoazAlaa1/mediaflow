import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as p;

import '../engine/download_exceptions.dart';

typedef ProcessStarter = Future<Process> Function(String executable, List<String> arguments);

/// Finds ffmpeg and merges separate video and audio streams into one file. Desktop only.
class FfmpegService {
  FfmpegService({this.configuredPath = '', ProcessStarter? startProcess, Map<String, String>? environment})
      : _start = startProcess ?? Process.start,
        _environment = environment ?? Platform.environment;

  /// Path set by the user; empty = search the PATH and common install folders.
  String configuredPath;
  final ProcessStarter _start;
  final Map<String, String> _environment;

  Future<String?> locate() async {
    if (Platform.isAndroid || Platform.isIOS) return null;
    if (configuredPath.isNotEmpty) return await File(configuredPath).exists() ? configuredPath : null;
    final name = Platform.isWindows ? 'ffmpeg.exe' : 'ffmpeg';
    final searchPath = _environment['PATH'] ?? _environment['Path'] ?? '';
    final folders = [
      ...searchPath.split(Platform.isWindows ? ';' : ':'),
      // GUI apps on macOS and Linux do not inherit the shell PATH.
      if (!Platform.isWindows) ...['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/snap/bin'],
    ];
    for (final folder in folders) {
      if (folder.trim().isEmpty) continue;
      final candidate = p.join(folder.trim(), name);
      if (await File(candidate).exists()) return candidate;
    }
    return null;
  }

  /// Copies the first video track of [video] and the first audio track of [audio] into [output].
  ///
  /// Works in a temporary file renamed on success. Completing [cancel] kills ffmpeg.
  Future<void> merge(
      {required String video, required String audio, required String output, Future<void>? cancel}) async {
    final executable = await locate();
    if (executable == null) {
      throw const FatalDownloadException('ffmpeg was not found. Install it or set its path in Settings.');
    }
    final ext = p.extension(output);
    final temp = '${p.withoutExtension(output)}.merging$ext';
    final process = await _start(executable, [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-y', //
      '-i', video, '-i', audio,
      '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy',
      if (const {'.mp4', '.m4a', '.mov'}.contains(ext.toLowerCase())) ...['-movflags', '+faststart'],
      temp,
    ]);
    var canceled = false;
    unawaited(cancel?.then((_) {
      canceled = true;
      process.kill();
    }));
    final errors = StringBuffer();
    final stderrDone = process.stderr.transform(const Utf8Decoder(allowMalformed: true)).forEach(errors.write);
    final stdoutDone = process.stdout.drain<void>();
    final code = await process.exitCode;
    await Future.wait([stderrDone, stdoutDone]);
    if (code != 0 || canceled) {
      await _deleteIfExists(File(temp));
      if (canceled) throw const FatalDownloadException('Merging was stopped');
      final message = errors.toString().trim();
      throw FatalDownloadException(
          'ffmpeg could not merge the streams (exit code $code)${message.isEmpty ? '' : ': ${_tail(message)}'}');
    }
    await _deleteIfExists(File(output));
    await File(temp).rename(output);
  }

  static String _tail(String text) => text.length <= 500 ? text : '…${text.substring(text.length - 500)}';

  static Future<void> _deleteIfExists(File file) async {
    if (await file.exists()) await file.delete();
  }
}
