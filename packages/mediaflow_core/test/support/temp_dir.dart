import 'dart:io';

/// Deletes [dir], retrying while Windows still keeps just-replaced files pending deletion (e.g. while scanned).
Future<void> deleteTempDir(Directory dir) async {
  for (var attempt = 1;; attempt++) {
    try {
      await dir.delete(recursive: true);
      return;
    } on FileSystemException {
      if (attempt == 5) rethrow;
      await Future<void>.delayed(Duration(milliseconds: 50 * attempt));
    }
  }
}
