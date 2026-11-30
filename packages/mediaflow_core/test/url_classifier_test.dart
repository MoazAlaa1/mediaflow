import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:test/test.dart';

void main() {
  const id = 'dQw4w9WgXcQ';
  const list = 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';

  void expectUrl(String input, UrlKind kind, {String? videoId, String? playlistId}) {
    final result = classifyUrl(input);
    expect(result.kind, kind, reason: input);
    expect(result.videoId, videoId, reason: input);
    expect(result.playlistId, playlistId, reason: input);
  }

  test('recognizes YouTube videos in every link form', () {
    for (final input in [
      'https://www.youtube.com/watch?v=$id',
      'http://youtube.com/watch?feature=share&v=$id&t=42',
      'm.youtube.com/watch?v=$id',
      'https://music.youtube.com/watch?v=$id',
      'https://youtu.be/$id?si=abc',
      'https://www.youtube.com/embed/$id',
      'https://www.youtube-nocookie.com/embed/$id',
      'https://www.youtube.com/live/$id',
      '  https://www.youtube.com/v/$id  ',
    ]) {
      expectUrl(input, UrlKind.youtubeVideo, videoId: id);
    }
  });

  test('recognizes shorts', () {
    expectUrl('https://youtube.com/shorts/$id?feature=share', UrlKind.youtubeShort, videoId: id);
  });

  test('recognizes playlists and videos watched inside one', () {
    expectUrl('https://www.youtube.com/playlist?list=$list', UrlKind.youtubePlaylist, playlistId: list);
    expectUrl('https://www.youtube.com/watch?v=$id&list=$list&index=3', UrlKind.youtubeVideo,
        videoId: id, playlistId: list);
    // Auto-generated mixes cannot be listed; only the video counts.
    expectUrl('https://www.youtube.com/watch?v=$id&list=RD$id', UrlKind.youtubeVideo, videoId: id);
  });

  test('treats other http links as direct downloads', () {
    final result = classifyUrl('example.com/files/movie.mp4');
    expect(result.kind, UrlKind.http);
    expect(result.uri.toString(), 'https://example.com/files/movie.mp4');
  });

  test('rejects text that is not a usable link', () {
    for (final input in [
      '',
      'not a url',
      'ftp://example.com/file',
      'localhost',
      'https://www.youtube.com/watch?v=short',
      'https://www.youtube.com/playlist',
      'https://www.youtube.com/@channel',
    ]) {
      expect(classifyUrl(input).kind, UrlKind.invalid, reason: input);
    }
  });
}
