import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path/path.dart' as p;

bool get _isDesktop => Platform.isWindows || Platform.isMacOS || Platform.isLinux;

/// Lets the user choose a folder. Returns null when cancelled or on failure.
Future<String?> pickFolder({String? initialDirectory}) async {
  try {
    return await FilePicker.platform.getDirectoryPath(initialDirectory: initialDirectory);
  } catch (e) {
    debugPrint('pickFolder failed: $e');
    return null;
  }
}

/// Opens [path] with the default application. Never throws.
Future<void> openFile(String path) async {
  try {
    if (!_isDesktop) {
      await OpenFilex.open(path);
      return;
    }
    await _openWithShell(path);
  } catch (e) {
    debugPrint('openFile failed: $e');
  }
}

/// Shows [path] in the system file manager (selected where supported). Never throws.
Future<void> revealInFolder(String path) async {
  try {
    final fileExists = await File(path).exists();
    final parent = p.dirname(path);
    if (!_isDesktop) {
      // Mobile platforms have no folder browser; open the file itself.
      if (fileExists) await OpenFilex.open(path);
      return;
    }
    if (!fileExists) {
      if (await Directory(parent).exists()) await _openWithShell(parent);
      return;
    }
    if (Platform.isWindows) {
      // explorer.exe returns a non-zero exit code even on success, so the result is ignored.
      await Process.run('explorer.exe', ['/select,$path']);
    } else if (Platform.isMacOS) {
      await Process.run('open', ['-R', path]);
    } else {
      await Process.run('xdg-open', [parent]);
    }
  } catch (e) {
    debugPrint('revealInFolder failed: $e');
  }
}

Future<void> _openWithShell(String target) async {
  final ProcessResult result;
  if (Platform.isWindows) {
    result = await Process.run('cmd', ['/c', 'start', '', target]);
  } else if (Platform.isMacOS) {
    result = await Process.run('open', [target]);
  } else {
    result = await Process.run('xdg-open', [target]);
  }
  if (result.exitCode != 0) debugPrint('Could not open $target: ${result.stderr}');
}
