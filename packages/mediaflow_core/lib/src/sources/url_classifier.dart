enum UrlKind { youtubeVideo, youtubeShort, youtubePlaylist, http, invalid }

/// What a user-entered link points to, decided without any network access.
class ClassifiedUrl {
  const ClassifiedUrl(this.kind, {this.uri, this.videoId, this.playlistId});

  final UrlKind kind;

  /// Normalized link (scheme added when missing); null when the input is not an http(s) link.
  final Uri? uri;
  final String? videoId;

  /// Playlist of a playlist page, or the playlist a watched video belongs to.
  final String? playlistId;

  bool get isYouTube => kind == UrlKind.youtubeVideo || kind == UrlKind.youtubeShort || kind == UrlKind.youtubePlaylist;
}

final _videoId = RegExp(r'^[A-Za-z0-9_-]{11}$');
final _playlistId = RegExp(r'^[A-Za-z0-9_-]{12,}$');
const _youtubeHosts = {'youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'};
const _idPaths = {'shorts', 'embed', 'live', 'v', 'e'};

ClassifiedUrl classifyUrl(String input) {
  var text = input.trim();
  if (text.isEmpty || text.contains(RegExp(r'\s'))) return const ClassifiedUrl(UrlKind.invalid);
  if (!text.contains('://')) text = 'https://$text';
  final uri = Uri.tryParse(text);
  if (uri == null || (uri.scheme != 'http' && uri.scheme != 'https') || !uri.host.contains('.')) {
    return const ClassifiedUrl(UrlKind.invalid);
  }
  final host = uri.host.toLowerCase().replaceFirst(RegExp(r'^www\.'), '');
  final segments = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  final list = uri.queryParameters['list'];
  // Mixes (RD...) and similar auto-generated lists cannot be enumerated; keep only the video.
  final playlistId = list != null && _playlistId.hasMatch(list) && !list.startsWith('RD') ? list : null;

  String? videoId;
  var kind = UrlKind.youtubeVideo;
  if (host == 'youtu.be') {
    videoId = segments.firstOrNull;
  } else if (_youtubeHosts.contains(host)) {
    if (segments.firstOrNull == 'watch') {
      videoId = uri.queryParameters['v'];
    } else if (segments.firstOrNull == 'playlist') {
      if (playlistId != null) return ClassifiedUrl(UrlKind.youtubePlaylist, uri: uri, playlistId: playlistId);
    } else if (segments.length >= 2 && _idPaths.contains(segments[0])) {
      videoId = segments[1];
      if (segments[0] == 'shorts') kind = UrlKind.youtubeShort;
    }
  } else {
    return ClassifiedUrl(UrlKind.http, uri: uri);
  }
  if (videoId == null || !_videoId.hasMatch(videoId)) return ClassifiedUrl(UrlKind.invalid, uri: uri);
  return ClassifiedUrl(kind, uri: uri, videoId: videoId, playlistId: playlistId);
}
