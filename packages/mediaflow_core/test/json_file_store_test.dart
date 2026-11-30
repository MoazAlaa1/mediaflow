import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:test/test.dart';

void main() {
  late Directory dir;
  late String path;

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('mediaflow_store');
    path = '${dir.path}${Platform.pathSeparator}queue.json';
  });

  tearDown(() => dir.delete(recursive: true));

  test('round-trips documents and keeps the last write', () async {
    final store = JsonFileStore(path);
    expect(await store.read(), isNull);
    final writes = [
      for (var i = 0; i < 20; i++) store.write({'n': i})
    ];
    await Future.wait(writes);
    expect(await JsonFileStore(path).read(), {'n': 19});
    expect(File('$path.tmp').existsSync(), isFalse);
  });

  test('prefers a valid leftover temp file (crash between write and rename)', () async {
    await JsonFileStore(path).write({'v': 1});
    File('$path.tmp').writeAsStringSync('{"v":2}');
    expect(await JsonFileStore(path).read(), {'v': 2});
  });

  test('ignores a half-written temp file', () async {
    await JsonFileStore(path).write({'v': 1});
    File('$path.tmp').writeAsStringSync('{"v":');
    expect(await JsonFileStore(path).read(), {'v': 1});
  });
}
