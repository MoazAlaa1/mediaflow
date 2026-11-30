import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:test/test.dart';

MediaStream video(String id, int height, String container, {String codec = 'avc1', int bitrate = 1000}) => MediaStream(
    id: id,
    kind: StreamKind.video,
    container: container,
    codec: codec,
    height: height,
    bitrate: bitrate,
    sizeBytes: 100);

MediaStream audio(String id, String container, int bitrate) =>
    MediaStream(id: id, kind: StreamKind.audio, container: container, bitrate: bitrate, sizeBytes: 10);

final streams = [
  video('137', 1080, 'mp4'),
  video('399', 1080, 'mp4', codec: 'av01', bitrate: 2000),
  video('248', 1080, 'webm', codec: 'vp9', bitrate: 3000),
  video('313', 2160, 'webm', codec: 'vp9'),
  video('136', 720, 'mp4'),
  video('160', 144, 'mp4'),
  const MediaStream(id: '18', kind: StreamKind.muxed, container: 'mp4', height: 360, bitrate: 500),
  audio('140', 'm4a', 128000),
  audio('251', 'webm', 160000),
];

void main() {
  group('buildFormatChoices', () {
    test('pairs every height with matching audio when ffmpeg is available', () {
      final formats = buildFormatChoices(streams, canMerge: true);
      expect(formats.map((f) => '${f.label}:${f.extension}:${f.video?.id}+${f.audio?.id}'), [
        '2160p:webm:313+251',
        '1080p:mp4:137+140', // H.264 MP4 beats AV1 and VP9 at the same height
        '720p:mp4:136+140',
        '360p:mp4:18+null',
        '144p:mp4:160+140',
        'Audio 128 kbps:m4a:null+140',
        'Audio 160 kbps:webm:null+251',
      ]);
      expect(formats[1].needsMerge, isTrue);
      expect(formats[1].sizeBytes, 110);
    });

    test('offers single streams only without ffmpeg', () {
      final formats = buildFormatChoices(streams, canMerge: false);
      expect(formats.map((f) => f.label), [
        '2160p (no audio)',
        '1080p (no audio)',
        '720p (no audio)',
        '360p',
        '144p (no audio)',
        'Audio 128 kbps',
        'Audio 160 kbps',
      ]);
      expect(formats.any((f) => f.needsMerge), isFalse);
    });

    test('round-trips a choice through JSON without the short-lived link', () {
      final choice = FormatChoice(
        label: '720p',
        extension: 'mp4',
        video:
            MediaStream(id: '136', kind: StreamKind.video, container: 'mp4', height: 720, url: Uri.parse('https://x')),
        audio: audio('140', 'm4a', 128000),
      );
      final copy = FormatChoice.fromJson(choice.toJson());
      expect(copy.toJson(), choice.toJson());
      expect(copy.video!.url, isNull);
    });
  });

  group('pickFormat', () {
    final merged = buildFormatChoices(streams, canMerge: true);
    final single = buildFormatChoices(streams, canMerge: false);

    test('takes the best video for "best"', () {
      expect(pickFormat(merged)!.label, '2160p');
    });

    test('takes the highest video not above the preset', () {
      expect(pickFormat(merged, quality: '1440p')!.label, '1080p');
      expect(pickFormat(merged, quality: '480p')!.label, '360p');
    });

    test('falls back to the lowest video when all are above the preset', () {
      final formats = buildFormatChoices([video('137', 1080, 'mp4'), audio('140', 'm4a', 1)], canMerge: true);
      expect(pickFormat(formats, quality: '360p')!.label, '1080p');
    });

    test('prefers formats with audio when ffmpeg is missing', () {
      expect(pickFormat(single)!.label, '360p');
    });

    test('picks audio by extension', () {
      expect(pickFormat(merged, audioOnly: true)!.extension, 'm4a');
      expect(pickFormat(merged, audioOnly: true, extension: 'webm')!.extension, 'webm');
    });
  });
}
