import 'dart:convert';
import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;
import 'package:test/test.dart';

void main() {
  group('renderFilename', () {
    test('fills placeholders and drops brackets of missing values', () {
      expect(renderFilename(defaultFilenameTemplate, {'title': 'My Video', 'id': 'abc', 'ext': 'mp4'}),
          'My Video [abc].mp4');
    });

    test('creates folders only from the template', () {
      final path = renderFilename(
          '{playlist}/{index} - {title}.{ext}', {'playlist': 'Mix: 2024', 'index': 3, 'title': 'a/b\\c', 'ext': 'm4a'});
      expect(p.split(path), ['Mix - 2024', '3 - a-b-c.m4a']);
    });

    test('cannot escape the download folder', () {
      final path = renderFilename('{playlist}/{title}.{ext}', {'playlist': '..', 'title': '../../etc', 'ext': 'mp4'});
      expect(p.split(path).any((s) => s == '..' || s == '.'), isFalse);
      expect(p.isAbsolute(path), isFalse);
      expect(p.isAbsolute(renderFilename('/{title}.{ext}', {'title': 'x', 'ext': 'mp4'})), isFalse);
    });

    test('names files without a title', () {
      expect(renderFilename('{title}.{ext}', {'ext': 'mp4'}), 'download.mp4');
    });
  });

  group('sanitizeFilename', () {
    test('replaces characters that are illegal on any platform', () {
      expect(sanitizeFilename('What? "Live" <at> 10:30 | a*b\x01.mp4'), "What 'Live' at 10 -30 - ab.mp4");
    });

    test('avoids hidden, reserved and trailing-dot names', () {
      expect(sanitizeFilename('.hidden video.mp4'), 'hidden video.mp4');
      expect(sanitizeFilename('CON.mp4'), '_CON.mp4');
      expect(sanitizeFilename('lpt1'), '_lpt1');
      expect(sanitizeFilename('name. . '), 'name');
      expect(sanitizeFilename('--flag.mp4'), 'flag.mp4');
      expect(sanitizeFilename('   '), 'download');
    });

    test('truncates long names to a byte budget and keeps the extension', () {
      final name = sanitizeFilename('${'é' * 300}.webm', maxBytes: 100);
      expect(name, endsWith('.webm'));
      expect(utf8.encode(name).length, lessThanOrEqualTo(100));
    });
  });

  group('resolveCollision', () {
    late Directory dir;
    late String target;

    setUp(() async {
      dir = await Directory.systemTemp.createTemp('mediaflow_naming');
      target = p.join(dir.path, 'video.mp4');
    });

    tearDown(() => dir.delete(recursive: true));

    test('keeps a free path under every policy', () async {
      for (final policy in CollisionPolicy.values) {
        expect(await resolveCollision(target, policy), target);
      }
    });

    test('applies the policy to an existing file', () async {
      await File(target).writeAsString('x');
      await File(p.join(dir.path, 'video (1).mp4')).writeAsString('x');
      expect(await resolveCollision(target, CollisionPolicy.rename), p.join(dir.path, 'video (2).mp4'));
      expect(await resolveCollision(target, CollisionPolicy.overwrite), target);
      expect(await resolveCollision(target, CollisionPolicy.skip), isNull);
    });

    test('never overwrites a path claimed by another download', () async {
      expect(await resolveCollision(target, CollisionPolicy.overwrite, taken: [target]),
          p.join(dir.path, 'video (1).mp4'));
    });
  });
}
