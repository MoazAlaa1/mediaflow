import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;
import 'package:test/test.dart';

import 'support/fake_media_server.dart';
import 'support/media_fixtures.dart';
import 'support/temp_dir.dart';

/// Serves a fixed format instead of asking YouTube.
class FakeYouTube extends YouTubeResolver {
  FakeYouTube([this.format, this.fresh = const {}]);

  final FormatChoice? format;
  final Map<String, Uri> fresh;
  final refreshed = <String>[];

  @override
  Future<FormatChoice> resolveFormat(Map<String, dynamic> source, {required bool canMerge, String? extension}) async =>
      format!;

  @override
  Future<Uri> streamUrl(String videoId, String streamId) async {
    refreshed.add(streamId);
    return fresh[streamId]!;
  }
}

void main() {
  group('requests', () {
    const info = MediaInfo(
      id: 'abcdefghijk',
      provider: 'youtube',
      url: 'https://www.youtube.com/watch?v=abcdefghijk',
      title: 'Talk: Dart',
      author: 'Speaker',
      formats: [],
    );
    const format = FormatChoice(
      label: '720p',
      extension: 'mp4',
      video: MediaStream(id: '136', kind: StreamKind.video, container: 'mp4', height: 720),
      audio: MediaStream(id: '140', kind: StreamKind.audio, container: 'm4a'),
    );

    test('video request renders the template and stores the format', () {
      final request = mediaRequest(info, format, folder: 'out', template: defaultFilenameTemplate);
      expect(request.savePath, p.join('out', 'Talk - Dart [abcdefghijk] [720p].mp4'));
      expect(request.source['videoId'], 'abcdefghijk');
      expect(FormatChoice.fromJson(request.source['format'] as Map<String, dynamic>).needsMerge, isTrue);
    });

    test('direct files keep their own name', () {
      const file = MediaInfo(id: 'u', provider: 'http', url: 'https://x/a.zip', title: 'archive', formats: []);
      const zip = FormatChoice(
          label: 'ZIP', extension: 'zip', video: MediaStream(id: 'file', kind: StreamKind.muxed, container: 'zip'));
      final request = mediaRequest(file, zip, folder: 'out', template: defaultFilenameTemplate);
      expect(request.savePath, p.join('out', 'archive.zip'));
      expect(request.source, {'provider': 'http', 'url': 'https://x/a.zip'});
    });

    test('playlist requests share a group and a folder', () {
      final playlist = PlaylistInfo(
        id: 'PL1',
        url: 'https://www.youtube.com/playlist?list=PL1',
        title: 'Course: Part 1',
        entries: [for (var i = 1; i <= 12; i++) PlaylistEntry(videoId: 'v$i'.padRight(11, 'x'), title: 'Lesson $i')],
      );
      final requests = playlistRequests(playlist, folder: 'out', template: '{index} - {title}.{ext}', quality: '720p');
      expect(requests, hasLength(12));
      expect(requests.first.savePath, p.join('out', 'Course - Part 1', '01 - Lesson 1.mp4'));
      expect(requests.every((r) => r.groupId == 'PL1'), isTrue);
      expect(requests.first.source,
          {'provider': 'youtube', 'videoId': 'v1xxxxxxxxx', 'quality': '720p', 'audioOnly': false});

      final audio = playlistRequests(playlist, folder: 'out', template: '{playlist}/{title}.{ext}', audioOnly: true);
      expect(audio.last.savePath, p.join('out', 'Course - Part 1', 'Lesson 12.m4a'));
    });
  });

  group('runner', () {
    late Directory dir;
    final servers = <FakeMediaServer>[];
    final queues = <QueueManager>[];
    String? ffmpeg;

    setUpAll(() async => ffmpeg = await findFfmpeg());

    setUp(() async => dir = await Directory.systemTemp.createTemp('mediaflow_runner'));

    tearDown(() async {
      for (final queue in queues) {
        await queue.dispose();
      }
      for (final server in servers) {
        await server.close();
      }
      queues.clear();
      servers.clear();
      await deleteTempDir(dir);
    });

    Future<FakeMediaServer> serve(List<int> bytes) async {
      final server = FakeMediaServer(Uint8List.fromList(bytes));
      await server.start();
      servers.add(server);
      return server;
    }

    Future<DownloadTask> run(MediaDownloader downloader, DownloadRequest request) async {
      final queue = QueueManager(
        storePath: p.join(dir.path, 'tasks.json'),
        runner: downloader.call,
        settings: const AppSettings(connectionsPerDownload: 1),
        transferConfig: const TransferConfig(baseBackoff: Duration(milliseconds: 10)),
      );
      queues.add(queue);
      await queue.add(request);
      final tasks =
          await queue.changes.firstWhere((t) => t.single.status.isFinished).timeout(const Duration(seconds: 20));
      return tasks.single;
    }

    DownloadRequest youtubeRequest(String name) => DownloadRequest(
          url: 'https://www.youtube.com/watch?v=abcdefghijk',
          title: name,
          savePath: p.join(dir.path, name),
          source: const {'provider': 'youtube', 'videoId': 'abcdefghijk'},
        );

    test('downloads direct files', () async {
      final server = await serve(randomBytes(300 * 1024));
      final downloader = MediaDownloader(youtube: FakeYouTube(), ffmpeg: FfmpegService());
      final task = await run(
        downloader,
        DownloadRequest(
            url: '${server.url}',
            title: 'file',
            savePath: p.join(dir.path, 'file.bin'),
            source: {'provider': 'http', 'url': '${server.url}'}),
      );
      expect(task.status, TaskStatus.completed);
      expect(await File(task.savePath).readAsBytes(), server.payload);
    });

    test('refreshes an expired stream link and continues', () async {
      final server = await serve(randomBytes(300 * 1024));
      server.validToken = 'fresh';
      final youtube = FakeYouTube(
        FormatChoice(
          label: 'Audio',
          extension: 'm4a',
          audio: MediaStream(id: '140', kind: StreamKind.audio, container: 'm4a', url: server.urlWithToken('stale')),
        ),
        {'140': server.urlWithToken('fresh')},
      );
      final task = await run(MediaDownloader(youtube: youtube, ffmpeg: FfmpegService()), youtubeRequest('song.m4a'));
      expect(task.status, TaskStatus.completed);
      expect(youtube.refreshed, ['140']);
      expect(await File(task.savePath).readAsBytes(), server.payload);
    });

    test('downloads video and audio separately and merges them', () async {
      if (ffmpeg == null) return markTestSkipped('ffmpeg not installed');
      final fixtures = await Directory(p.join(dir.path, 'fixtures')).create();
      final (videoFile, audioFile) = await makeStreamFixtures(ffmpeg!, fixtures.path);
      final videoServer = await serve(await File(videoFile).readAsBytes());
      final audioServer = await serve(await File(audioFile).readAsBytes());
      final youtube = FakeYouTube(FormatChoice(
        label: '120p',
        extension: 'mp4',
        video: MediaStream(id: '160', kind: StreamKind.video, container: 'mp4', height: 120, url: videoServer.url),
        audio: MediaStream(id: '140', kind: StreamKind.audio, container: 'm4a', url: audioServer.url),
      ));
      final task = await run(
        MediaDownloader(youtube: youtube, ffmpeg: FfmpegService(configuredPath: ffmpeg!)),
        youtubeRequest('clip.mp4'),
      );
      expect(task.status, TaskStatus.completed, reason: task.error);
      expect(await streamTypes(ffmpeg!, task.savePath), ['video', 'audio']);
      expect(dir.listSync().map((e) => p.basename(e.path)), unorderedEquals(['clip.mp4', 'fixtures', 'tasks.json']));
    });

    test('fails clearly when a merge is needed but ffmpeg is missing', () async {
      final youtube = FakeYouTube(FormatChoice(
        label: '1080p',
        extension: 'mp4',
        video: MediaStream(id: '137', kind: StreamKind.video, container: 'mp4', url: Uri.parse('http://127.0.0.1:9/v')),
        audio: MediaStream(id: '140', kind: StreamKind.audio, container: 'm4a', url: Uri.parse('http://127.0.0.1:9/a')),
      ));
      final ffmpegMissing = FfmpegService(configuredPath: p.join(dir.path, 'missing'));
      final task = await run(MediaDownloader(youtube: youtube, ffmpeg: ffmpegMissing), youtubeRequest('hd.mp4'));
      expect(task.status, TaskStatus.failed);
      expect(task.error, contains('ffmpeg'));
    });
  });
}
