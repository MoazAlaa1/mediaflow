import 'dart:collection';
import 'dart:math';

/// Transfer rate over a sliding time window; decays to zero when bytes stop arriving.
class SpeedMeter {
  SpeedMeter({this.window = const Duration(seconds: 5)});

  final Duration window;
  final _clock = Stopwatch()..start();
  final _samples = Queue<(int, int)>();
  int _windowBytes = 0;

  void add(int bytes) {
    final now = _clock.elapsedMicroseconds;
    _samples.add((now, bytes));
    _windowBytes += bytes;
    _trim(now);
  }

  double get bytesPerSecond {
    final now = _clock.elapsedMicroseconds;
    _trim(now);
    final span = min(now, window.inMicroseconds);
    return span <= 0 ? 0 : _windowBytes * 1e6 / span;
  }

  void _trim(int now) {
    while (_samples.isNotEmpty && now - _samples.first.$1 > window.inMicroseconds) {
      _windowBytes -= _samples.removeFirst().$2;
    }
  }
}
