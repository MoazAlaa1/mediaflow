import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// Crash-safe JSON document on disk.
///
/// Writes go to `<path>.tmp` first and are then renamed over the target, so the
/// file is never observed half-written. Writes are serialized in call order.
class JsonFileStore {
  JsonFileStore(String path)
      : _file = File(path),
        _temp = File('$path.tmp');

  final File _file;
  final File _temp;
  Future<void> _pending = Future.value();

  /// Returns the stored document, or null when nothing valid is stored.
  Future<Object?> read() async {
    await _pending.catchError((Object _) {});
    // A temp file only survives when the process died between write and rename,
    // so a valid one is newer than the main file.
    for (final file in [_temp, _file]) {
      try {
        if (await file.exists()) return jsonDecode(await file.readAsString());
      } on FormatException {
        continue;
      }
    }
    return null;
  }

  Future<void> write(Object? document) {
    final result = _pending.catchError((Object _) {}).then((_) => _write(document));
    _pending = result;
    return result;
  }

  Future<void> _write(Object? document) async {
    await _temp.parent.create(recursive: true);
    final raf = await _temp.open(mode: FileMode.write);
    try {
      await raf.writeString(jsonEncode(document));
      await raf.flush();
    } finally {
      await raf.close();
    }
    await _temp.rename(_file.path);
  }
}
