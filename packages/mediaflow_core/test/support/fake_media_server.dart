import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

Uint8List randomBytes(int length, {int seed = 7}) {
  final random = Random(seed);
  return Uint8List.fromList(List.generate(length, (_) => random.nextInt(256)));
}

/// Local HTTP server serving [payload] with switchable failure modes.
class FakeMediaServer {
  FakeMediaServer(this.payload);

  Uint8List payload;
  bool supportRanges = true;
  String? etag;

  /// Added to every successful response, e.g. content-type or content-disposition.
  final headers = <String, String>{};

  /// When set, requests must carry `?token=<validToken>` or get 403.
  String? validToken;

  /// Next [dropsRemaining] bodies longer than [dropAfterBytes] are cut off mid-transfer.
  int dropAfterBytes = 0;
  int dropsRemaining = 0;

  /// Next [stallsRemaining] bodies send [stallAfterBytes] bytes and then hang.
  int stallAfterBytes = 0;
  int stallsRemaining = 0;

  /// Next [failRemaining] requests answer [failStatus].
  int failStatus = 503;
  int failRemaining = 0;

  /// Delay between 16 KiB body chunks, to make transfers slow enough to interrupt.
  Duration? chunkDelay;

  final requestedRanges = <String?>[];
  final requestedTokens = <String?>[];
  late HttpServer _server;

  Uri get url => Uri.parse('http://127.0.0.1:${_server.port}/media.bin');
  Uri urlWithToken(String token) => url.replace(queryParameters: {'token': token});

  Future<void> start() async {
    _server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _server.listen(_handle);
  }

  Future<void> close() => _server.close(force: true);

  Future<void> _handle(HttpRequest request) async {
    final response = request.response;
    final range = request.headers.value('range');
    requestedRanges.add(range);
    requestedTokens.add(request.uri.queryParameters['token']);
    try {
      if (failRemaining > 0) {
        failRemaining--;
        response.statusCode = failStatus;
        return await response.close();
      }
      if (validToken != null && request.uri.queryParameters['token'] != validToken) {
        response.statusCode = 403;
        return await response.close();
      }
      if (etag != null) response.headers.set('etag', etag!);
      headers.forEach(response.headers.set);
      var start = 0, end = payload.length - 1;
      response.statusCode = 200;
      if (supportRanges) {
        response.headers.set('accept-ranges', 'bytes');
        final match = range == null ? null : RegExp(r'bytes=(\d+)-(\d*)').firstMatch(range);
        if (match != null) {
          start = int.parse(match[1]!);
          if (match[2]!.isNotEmpty) end = min(int.parse(match[2]!), payload.length - 1);
          if (start >= payload.length) {
            response.statusCode = 416;
            response.headers.set('content-range', 'bytes */${payload.length}');
            return await response.close();
          }
          response.statusCode = 206;
          response.headers.set('content-range', 'bytes $start-$end/${payload.length}');
        }
      }
      final body = payload.sublist(start, end + 1);
      response.contentLength = body.length;

      if (dropsRemaining > 0 && body.length > dropAfterBytes) {
        dropsRemaining--;
        final socket = await response.detachSocket();
        socket.add(body.sublist(0, dropAfterBytes));
        await socket.flush();
        socket.destroy();
        return;
      }
      if (stallsRemaining > 0 && body.length > stallAfterBytes) {
        stallsRemaining--;
        response.add(body.sublist(0, stallAfterBytes));
        await response.flush();
        return; // Never completes; the client must give up on its own.
      }
      for (var i = 0; i < body.length; i += 16 * 1024) {
        response.add(body.sublist(i, min(i + 16 * 1024, body.length)));
        // Read once: a test may clear it while an earlier response is still streaming.
        final delay = chunkDelay;
        if (delay != null) {
          await response.flush();
          await Future<void>.delayed(delay);
        }
      }
      await response.close();
    } on SocketException {
      // Client went away mid-response.
    } on HttpException {
      // Client went away mid-response.
    }
  }
}
