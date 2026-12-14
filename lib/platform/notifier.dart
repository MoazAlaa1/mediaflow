import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

/// Shows a system notification when a download completes or fails. No-op where unsupported (e.g. Windows).
class DownloadNotifier {
  DownloadNotifier(this.queue, this.settings);

  final QueueManager queue;
  final AppSettings Function() settings;

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  final Map<String, TaskStatus> _lastStatus = {};
  StreamSubscription<List<DownloadTask>>? _subscription;

  static const _details = NotificationDetails(
    android: AndroidNotificationDetails(
      'downloads',
      'Downloads',
      channelDescription: 'Download completion and failure alerts',
    ),
    iOS: DarwinNotificationDetails(),
    macOS: DarwinNotificationDetails(),
    linux: LinuxNotificationDetails(),
  );

  Future<void> start() async {
    if (kIsWeb || Platform.isWindows) return;
    try {
      final ok = await _plugin.initialize(
        const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
          iOS: DarwinInitializationSettings(),
          macOS: DarwinInitializationSettings(),
          linux: LinuxInitializationSettings(defaultActionName: 'Open'),
        ),
      );
      if (ok == false) return;
      await _plugin
          .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
          ?.requestNotificationsPermission();
    } catch (e) {
      debugPrint('Notifications unavailable: $e');
      return;
    }
    for (final task in queue.tasks) {
      _lastStatus[task.id] = task.status;
    }
    _subscription = queue.changes.listen(_onChanges);
  }

  void _onChanges(List<DownloadTask> tasks) {
    final current = <String, TaskStatus>{};
    for (final task in tasks) {
      current[task.id] = task.status;
      final previous = _lastStatus[task.id];
      if (previous == task.status) continue;
      final s = settings();
      if (task.status == TaskStatus.completed && s.notifyOnComplete) {
        _show(task, 'Download complete', task.title);
      } else if (task.status == TaskStatus.failed && s.notifyOnFailure) {
        _show(task, 'Download failed', task.error ?? task.title);
      }
    }
    _lastStatus
      ..clear()
      ..addAll(current);
  }

  void _show(DownloadTask task, String title, String body) {
    _plugin
        .show(task.id.hashCode & 0x7fffffff, title, body, _details)
        .catchError((Object e) => debugPrint('Notification failed: $e'));
  }

  Future<void> dispose() async {
    await _subscription?.cancel();
    _subscription = null;
  }
}
