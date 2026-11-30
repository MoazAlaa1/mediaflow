import 'dart:math';

/// Token-bucket rate limiter shared by every transfer that should respect one cap.
class BandwidthLimiter {
  BandwidthLimiter([int bytesPerSecond = 0]) : _rate = max(0, bytesPerSecond);

  final _clock = Stopwatch()..start();
  int _rate;
  double _tokens = 0;
  int _last = 0;

  /// Cap in bytes per second; 0 disables limiting.
  int get bytesPerSecond => _rate;

  set bytesPerSecond(int value) {
    _rate = max(0, value);
    _tokens = 0;
    _last = _clock.elapsedMicroseconds;
  }

  /// Waits until [bytes] may be consumed. Concurrent callers share the debt.
  Future<void> acquire(int bytes) async {
    if (_rate <= 0) return;
    final now = _clock.elapsedMicroseconds;
    _tokens = min(_rate.toDouble(), _tokens + (now - _last) * _rate / 1e6);
    _last = now;
    _tokens -= bytes;
    if (_tokens < 0) {
      await Future<void>.delayed(Duration(microseconds: (-_tokens * 1e6 / _rate).ceil()));
    }
  }
}
