import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;
import 'package:test/test.dart';

import 'support/media_fixtures.dart';

void main() {
  late Directory dir;

  setUp(() async => dir = await Directory.systemTemp.createTemp('mediaflow_ffmpeg'));
  tearDown(() => dir.delete(recursive: true));

  group('locate', () {
    final name = Platform.isWindows ? 'ffmpeg.exe' : 'ffmpeg';

    test('searches the PATH', () async {
      final bin = await Directory(p.join(dir.path, 'bin')).create();
      await File(p.join(bin.path, name)).writeAsString('');
      final separator = Platform.isWindows ? ';' : ':';
      final service = FfmpegService(environment: {'PATH': '${p.join(dir.path, 'empty')}$separator${bin.path}'});
      expect(await service.locate(), p.join(bin.path, name));
    });

    test('uses only the configured path when one is set', () async {
      final configured = p.join(dir.path, name);
      final service = FfmpegService(configuredPath: configured, environment: {'PATH': ''});
      expect(await service.locate(), isNull);
      await File(configured).writeAsString('');
      expect(await service.locate(), configured);
    });
  });

  group('merge', () {
    String? ffmpeg;
    setUpAll(() async => ffmpeg = await findFfmpeg());

    test('combines video and audio into one file', () async {
      if (ffmpeg == null) return markTestSkipped('ffmpeg not installed');
      final (video, audio) = await makeStreamFixtures(ffmpeg!, dir.path);
      final output = p.join(dir.path, 'out.mp4');
      await File(output).writeAsString('old file to replace');
      await FfmpegService(configuredPath: ffmpeg!).merge(video: video, audio: audio, output: output);
      expect(await streamTypes(ffmpeg!, output), ['video', 'audio']);
      expect(File(p.join(dir.path, 'out.merging.mp4')).existsSync(), isFalse);
    });

    test('reports ffmpeg errors and leaves no temporary file', () async {
      if (ffmpeg == null) return markTestSkipped('ffmpeg not installed');
      final broken = p.join(dir.path, 'broken.mp4');
      await File(broken).writeAsString('not media');
      final output = p.join(dir.path, 'out.mp4');
      await expectLater(
        FfmpegService(configuredPath: ffmpeg!).merge(video: broken, audio: broken, output: output),
        throwsA(isA<FatalDownloadException>().having((e) => e.message, 'message', contains('ffmpeg'))),
      );
      expect(dir.listSync().map((e) => p.basename(e.path)), ['broken.mp4']);
    });

    test('fails clearly when ffmpeg is missing', () async {
      final service = FfmpegService(configuredPath: p.join(dir.path, 'missing'));
      await expectLater(service.merge(video: 'a', audio: 'b', output: 'c.mp4'), throwsA(isA<FatalDownloadException>()));
    });
  });
}
