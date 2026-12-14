import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

/// Mirrors the device's network state into [QueueManager.online] so waiting downloads resume automatically.
class ConnectivityWatcher {
  ConnectivityWatcher(this.queue);

  final QueueManager queue;
  final Connectivity _connectivity = Connectivity();
  StreamSubscription<List<ConnectivityResult>>? _subscription;

  Future<void> start() async {
    try {
      _apply(await _connectivity.checkConnectivity());
      _subscription = _connectivity.onConnectivityChanged.listen(
        _apply,
        onError: (Object e) => debugPrint('Connectivity stream error: $e'),
      );
    } catch (e) {
      // e.g. Linux without NetworkManager: assume online.
      debugPrint('Connectivity unavailable: $e');
      queue.online = true;
    }
  }

  void _apply(List<ConnectivityResult> results) {
    queue.online = results.any((r) => r != ConnectivityResult.none);
  }

  Future<void> dispose() async {
    await _subscription?.cancel();
    _subscription = null;
  }
}
