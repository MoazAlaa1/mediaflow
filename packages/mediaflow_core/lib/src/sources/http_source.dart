import 'dart:async';
import 'dart:io';

import 'package:path/path.dart' as p;

import '../engine/download_exceptions.dart';
import '../engine/resumable_transfer.dart';
import 'media_info.dart';

const _extensionsByType = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/flac': 'flac',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
};

/// Describes a direct file link (name, size, type) with a one-byte request.
class HttpSourceResolver {
  HttpSourceResolver({HttpClient? httpClient, this.timeout = const Duration(seconds: 30)}) : _client = httpClient;

  final HttpClient? _client;
  final Duration timeout;

  Future<MediaInfo> analyze(Uri url) async {
    final client = _client ??
        (HttpClient()
          ..connectionTimeout = timeout
          ..userAgent = defaultUserAgent);
    try {
      final request = await client.getUrl(url);
      request.headers
        ..set(HttpHeaders.rangeHeader, 'bytes=0-0')
        ..set(HttpHeaders.acceptEncodingHeader, 'identity');
      final response = await request.close().timeout(timeout);
      await response.listen(null).cancel();
      request.abort();

      final status = response.statusCode;
      if (status == 408 || status == 429 || status >= 500) throw ServerException('Server error (HTTP $status)', status);
      if (status != 200 && status != 206 && status != 416) {
        throw FatalDownloadException('The link cannot be downloaded (HTTP $status)', statusCode: status);
      }
      final type = response.headers.contentType?.mimeType;
      if (type == 'text/html') throw const FatalDownloadException('This link is a web page, not a downloadable file');

      final int? size;
      if (status == 206) {
        size = int.tryParse(response.headers.value(HttpHeaders.contentRangeHeader)?.split('/').last ?? '');
      } else {
        size = status == 416 ? 0 : (response.contentLength >= 0 ? response.contentLength : null);
      }
      final finalUrl = response.redirects.isEmpty ? url : url.resolveUri(response.redirects.last.location);
      final name = _fileName(response.headers.value('content-disposition')) ??
          finalUrl.pathSegments.lastWhere((s) => s.isNotEmpty, orElse: () => finalUrl.host);
      var ext = p.extension(name).replaceFirst('.', '').toLowerCase();
      if (ext.isEmpty) ext = _extensionsByType[type] ?? 'bin';
      return MediaInfo(
        id: url.toString(),
        provider: 'http',
        url: url.toString(),
        title: p.extension(name).isEmpty ? name : p.withoutExtension(name),
        formats: [
          FormatChoice(
            label: ext.toUpperCase(),
            extension: ext,
            video: MediaStream(id: 'file', kind: StreamKind.muxed, container: ext, sizeBytes: size, url: url),
          ),
        ],
      );
    } on TimeoutException {
      throw const NetworkException('The server did not answer');
    } finally {
      if (_client == null) client.close(force: true);
    }
  }

  static final _encodedName = RegExp(r"filename\*\s*=\s*([\w-]+)''([^;]+)", caseSensitive: false);
  static final _plainName = RegExp(r'filename\s*=\s*("([^"]*)"|[^;]+)', caseSensitive: false);

  static String? _fileName(String? disposition) {
    if (disposition == null) return null;
    final encoded = _encodedName.firstMatch(disposition);
    if (encoded != null) {
      try {
        return Uri.decodeComponent(encoded[2]!.trim());
      } on ArgumentError {
        // Fall back to the plain name.
      }
    }
    final plain = _plainName.firstMatch(disposition);
    final name = (plain?[2] ?? plain?[1])?.trim();
    return name == null || name.isEmpty ? null : p.basename(name.replaceAll('\\', '/'));
  }
}
