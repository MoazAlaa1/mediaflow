import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

/// Where the app keeps its own files and saves downloads by default.
class AppPaths {
  const AppPaths({required this.dataDir, required this.downloadDir});

  final String dataDir;
  final String downloadDir;

  String get settingsFile => p.join(dataDir, 'settings.json');
  String get tasksFile => p.join(dataDir, 'tasks.json');

  static Future<AppPaths> resolve() async {
    final data = await getApplicationSupportDirectory();
    Directory? downloads;
    if (Platform.isAndroid) {
      downloads = Directory('/storage/emulated/0/Download');
    } else if (!Platform.isIOS) {
      downloads = await getDownloadsDirectory();
    }
    downloads ??= await getApplicationDocumentsDirectory();
    return AppPaths(dataDir: data.path, downloadDir: p.join(downloads.path, 'MediaFlow'));
  }
}

/// Overridden in [createContainer].
final appPathsProvider = Provider<AppPaths>((ref) => throw UnimplementedError('appPathsProvider'));
final initialSettingsProvider = Provider<AppSettings>((ref) => throw UnimplementedError('initialSettingsProvider'));
final queueManagerProvider = Provider<QueueManager>((ref) => throw UnimplementedError('queueManagerProvider'));

final settingsProvider = NotifierProvider<SettingsController, AppSettings>(SettingsController.new);

class SettingsController extends Notifier<AppSettings> {
  @override
  AppSettings build() => ref.watch(initialSettingsProvider);

  /// Applies [change], hands the result to the queue and saves it.
  Future<void> update(AppSettings Function(AppSettings current) change) async {
    state = change(state);
    ref.read(queueManagerProvider).settings = state;
    await SettingsStore(ref.read(appPathsProvider).settingsFile).save(state);
  }
}

final youtubeResolverProvider = Provider<YouTubeResolver>((ref) {
  final resolver = YouTubeResolver();
  ref.onDispose(resolver.close);
  return resolver;
});

final httpSourceProvider = Provider<HttpSourceResolver>((ref) => HttpSourceResolver());

final ffmpegProvider = Provider<FfmpegService>(
  (ref) => FfmpegService(configuredPath: ref.watch(settingsProvider.select((s) => s.ffmpegPath))),
);

/// Detected ffmpeg executable, or null (always null on mobile).
final ffmpegPathProvider = FutureProvider<String?>((ref) => ref.watch(ffmpegProvider).locate());

/// Whether video-only and audio streams can be merged into one file.
final canMergeProvider = Provider<bool>((ref) => ref.watch(ffmpegPathProvider).valueOrNull != null);

/// Every task in queue order, updated on each change including progress.
final tasksProvider = StreamProvider<List<DownloadTask>>((ref) async* {
  final queue = ref.watch(queueManagerProvider);
  yield queue.tasks;
  yield* queue.changes;
});

/// Tasks shown on the Downloads page: everything not completed.
final activeTasksProvider = Provider<List<DownloadTask>>(
  (ref) => [
    for (final task in ref.watch(tasksProvider).valueOrNull ?? const <DownloadTask>[])
      if (task.status != TaskStatus.completed) task,
  ],
);

/// Completed tasks, newest first.
final completedTasksProvider = Provider<List<DownloadTask>>((ref) {
  final done = [
    for (final task in ref.watch(tasksProvider).valueOrNull ?? const <DownloadTask>[])
      if (task.status == TaskStatus.completed) task,
  ];
  return done..sort((a, b) => (b.completedAt ?? b.createdAt).compareTo(a.completedAt ?? a.createdAt));
});

/// Loads settings and saved tasks, then builds the container the app runs in.
Future<ProviderContainer> createContainer() async {
  final paths = await AppPaths.resolve();
  var settings = await SettingsStore(paths.settingsFile).load();
  if (settings.downloadFolder.isEmpty) settings = settings.copyWith(downloadFolder: paths.downloadDir);
  late final ProviderContainer container;
  final queue = QueueManager(
    storePath: paths.tasksFile,
    settings: settings,
    // Read per task so a changed ffmpeg path applies to the next download.
    runner: (task, run) => MediaDownloader(
      youtube: container.read(youtubeResolverProvider),
      ffmpeg: container.read(ffmpegProvider),
    ).call(task, run),
  );
  container = ProviderContainer(
    overrides: [
      appPathsProvider.overrideWithValue(paths),
      initialSettingsProvider.overrideWithValue(settings),
      queueManagerProvider.overrideWithValue(queue),
    ],
  );
  await queue.load();
  return container;
}
