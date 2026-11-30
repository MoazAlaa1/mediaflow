import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:test/test.dart';

import 'support/fake_media_server.dart';

void main() {
  late FakeMediaServer server;
  final resolver = HttpSourceResolver();

  setUp(() async {
    server = FakeMediaServer(randomBytes(5000));
    await server.start();
  });

  tearDown(() => server.close());

  test('reads name, size and type with a one-byte request', () async {
    final info = await resolver.analyze(server.url);
    expect(info.provider, 'http');
    expect(info.title, 'media');
    final format = info.formats.single;
    expect(format.extension, 'bin');
    expect(format.sizeBytes, 5000);
    expect(format.needsMerge, isFalse);
    expect(server.requestedRanges, ['bytes=0-0']);
  });

  test('knows the size when the server ignores ranges', () async {
    server.supportRanges = false;
    expect((await resolver.analyze(server.url)).formats.single.sizeBytes, 5000);
  });

  test('prefers the name from Content-Disposition', () async {
    server.headers['content-disposition'] =
        "attachment; filename=\"plain.mp4\"; filename*=UTF-8''%D9%81%D9%8A%D9%84%D9%85.mkv";
    final info = await resolver.analyze(server.url);
    expect(info.title, 'فيلم');
    expect(info.formats.single.extension, 'mkv');
  });

  test('uses the content type when the name has no extension', () async {
    server.headers['content-disposition'] = 'attachment; filename=../../download';
    server.headers['content-type'] = 'audio/mpeg';
    final info = await resolver.analyze(server.url);
    expect(info.title, 'download');
    expect(info.formats.single.extension, 'mp3');
  });

  test('rejects web pages and missing files', () async {
    server.headers['content-type'] = 'text/html; charset=utf-8';
    await expectLater(resolver.analyze(server.url), throwsA(isA<FatalDownloadException>()));

    server
      ..failStatus = 404
      ..failRemaining = 1;
    await expectLater(resolver.analyze(server.url), throwsA(isA<FatalDownloadException>()));
  });

  test('reports server errors as retryable', () async {
    server.failRemaining = 1;
    await expectLater(resolver.analyze(server.url), throwsA(isA<ServerException>()));
  });
}
