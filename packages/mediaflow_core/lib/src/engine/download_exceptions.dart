import 'dart:async';
import 'dart:io';

/// Failure of a download, classified by how the engine should recover.
sealed class DownloadException implements Exception {
  const DownloadException(this.message);

  final String message;

  @override
  String toString() => '$runtimeType: $message';
}

/// Connectivity problem (DNS, socket reset, timeout, TLS). Retried until it recovers.
final class NetworkException extends DownloadException {
  const NetworkException(super.message);
}

/// The server rejected the link (typically an expired signed URL). Fixed by re-resolving it.
final class LinkExpiredException extends DownloadException {
  const LinkExpiredException(super.message, this.statusCode);

  final int statusCode;
}

/// Transient server-side failure (408, 429, 5xx, bad range). Retried with backoff.
final class ServerException extends DownloadException {
  const ServerException(super.message, [this.statusCode]);

  final int? statusCode;
}

/// The remote file differs from the partially downloaded one. Parts are discarded.
final class SourceChangedException extends DownloadException {
  const SourceChangedException(super.message);
}

/// Unrecoverable failure (404, disk full, permission denied...).
final class FatalDownloadException extends DownloadException {
  const FatalDownloadException(super.message, {this.statusCode});

  final int? statusCode;
}

enum StopReason { paused, canceled }

/// Thrown by a transfer stopped on request. Parts are kept when paused.
final class TransferStoppedException extends DownloadException {
  TransferStoppedException(this.reason) : super('Transfer ${reason.name}');

  final StopReason reason;
}

/// Maps any error raised while downloading to a [DownloadException].
DownloadException classifyError(Object error) {
  if (error is DownloadException) return error;
  if (error is FileSystemException) {
    final code = error.osError?.errorCode;
    // ENOSPC (POSIX) and ERROR_HANDLE_DISK_FULL / ERROR_DISK_FULL (Windows).
    if (code == 28 || code == 39 || code == 112) {
      return FatalDownloadException('Not enough disk space to write ${error.path}');
    }
    return FatalDownloadException('Cannot write file: ${error.message} (${error.path})');
  }
  if (error is IOException || error is TimeoutException) return NetworkException(error.toString());
  if (error is HttpException) return NetworkException(error.message);
  return FatalDownloadException(error.toString());
}
