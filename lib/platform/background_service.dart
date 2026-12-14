import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

/// Entry point for the foreground-service isolate. Downloads run in the main
/// isolate; this handler does nothing except keep the service alive.
@pragma('vm:entry-point')
void startCallback() => FlutterForegroundTask.setTaskHandler(_IdleHandler());

class _IdleHandler extends TaskHandler {
  @override
  Future<void> onStart(DateTime timestamp, TaskStarter starter) async {}

  @override
  void onRepeatEvent(DateTime timestamp) {}

  @override
  Future<void> onDestroy(DateTime timestamp) async {}
}

/// Keeps the Android process alive with a foreground service while downloads
/// are active. No-op on other platforms.
class BackgroundService {
  BackgroundService(this.queue);

  final QueueManager queue;

  static const _activeStatuses = {
    TaskStatus.downloading,
    TaskStatus.queued,
    TaskStatus.retrying,
    TaskStatus.waitingForNetwork,
    TaskStatus.processing,
  };

  StreamSubscription<List<DownloadTask>>? _sub;
  Future<void> _pending = Future.value();
  bool _running = false;
  int _lastCount = -1;
  bool _permissionsAsked = false;

  bool get _supported => !kIsWeb && Platform.isAndroid;

  Future<void> start() async {
    if (!_supported) return;
    try {
      FlutterForegroundTask.init(
        androidNotificationOptions: AndroidNotificationOptions(
          channelId: 'mediaflow_background',
          channelName: 'Background downloads',
          channelDescription: 'Keeps downloads running while the app is in the background.',
          channelImportance: NotificationChannelImportance.LOW,
          priority: NotificationPriority.LOW,
        ),
        iosNotificationOptions: const IOSNotificationOptions(),
        foregroundTaskOptions: ForegroundTaskOptions(
          eventAction: ForegroundTaskEventAction.nothing(),
          allowWakeLock: true,
          allowWifiLock: true,
        ),
      );
      _running = await FlutterForegroundTask.isRunningService;
    } catch (e) {
      debugPrint('BackgroundService init failed: $e');
      return;
    }
    _sub = queue.changes.listen(_onTasks);
    _onTasks(queue.tasks);
  }

  Future<void> dispose() async {
    await _sub?.cancel();
    _sub = null;
    if (!_supported) return;
    await _pending;
    await _stop();
  }

  void _onTasks(List<DownloadTask> tasks) {
    final count = tasks.where((t) => _activeStatuses.contains(t.status)).length;
    // Serialize platform calls so start/update/stop never interleave.
    _pending = _pending.then((_) => _sync(count));
  }

  Future<void> _sync(int count) async {
    if (count == _lastCount && (count > 0) == _running) return;
    _lastCount = count;
    try {
      if (count == 0) {
        await _stop();
        return;
      }
      final text = count == 1 ? '1 download active' : '$count downloads active';
      if (_running) {
        await FlutterForegroundTask.updateService(notificationTitle: 'MediaFlow', notificationText: text);
      } else {
        await _askPermissions();
        await FlutterForegroundTask.startService(
          notificationTitle: 'MediaFlow',
          notificationText: text,
          callback: startCallback,
        );
        _running = await FlutterForegroundTask.isRunningService;
      }
    } catch (e) {
      debugPrint('BackgroundService sync failed: $e');
    }
  }

  Future<void> _stop() async {
    if (!_running) return;
    try {
      await FlutterForegroundTask.stopService();
    } catch (e) {
      debugPrint('BackgroundService stop failed: $e');
    }
    _running = false;
  }

  Future<void> _askPermissions() async {
    if (_permissionsAsked) return;
    _permissionsAsked = true;
    try {
      if (await FlutterForegroundTask.checkNotificationPermission() != NotificationPermission.granted) {
        await FlutterForegroundTask.requestNotificationPermission();
      }
      if (!await FlutterForegroundTask.isIgnoringBatteryOptimizations) {
        await FlutterForegroundTask.requestIgnoreBatteryOptimization();
      }
    } catch (e) {
      debugPrint('BackgroundService permission request failed: $e');
    }
  }
}
