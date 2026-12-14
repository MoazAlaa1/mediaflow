import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'platform/background_service.dart';
import 'platform/connectivity_watcher.dart';
import 'platform/notifier.dart';
import 'state/providers.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final container = await createContainer();
  final queue = container.read(queueManagerProvider);
  await ConnectivityWatcher(queue).start();
  await DownloadNotifier(queue, () => container.read(settingsProvider)).start();
  await BackgroundService(queue).start();
  runApp(UncontrolledProviderScope(container: container, child: const MediaFlowApp()));
}
