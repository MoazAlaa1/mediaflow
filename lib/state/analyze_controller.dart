import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

import 'providers.dart';

sealed class AnalyzeState {
  const AnalyzeState();
}

class AnalyzeIdle extends AnalyzeState {
  const AnalyzeIdle();
}

class AnalyzeLoading extends AnalyzeState {
  const AnalyzeLoading();
}

class AnalyzeVideo extends AnalyzeState {
  const AnalyzeVideo(this.info, this.selected);

  final MediaInfo info;
  final FormatChoice? selected;
}

class AnalyzePlaylist extends AnalyzeState {
  const AnalyzePlaylist(this.info, this.selectedIds, this.quality, this.audioOnly);

  final PlaylistInfo info;
  final Set<String> selectedIds;
  final String quality;
  final bool audioOnly;

  AnalyzePlaylist copyWith({Set<String>? selectedIds, String? quality, bool? audioOnly}) =>
      AnalyzePlaylist(info, selectedIds ?? this.selectedIds, quality ?? this.quality, audioOnly ?? this.audioOnly);
}

class AnalyzeError extends AnalyzeState {
  const AnalyzeError(this.message);

  final String message;
}

final analyzeProvider = NotifierProvider.autoDispose<AnalyzeController, AnalyzeState>(AnalyzeController.new);

class AnalyzeController extends AutoDisposeNotifier<AnalyzeState> {
  /// Bumped on every analyze/reset so late results of an older request are dropped.
  int _generation = 0;

  @override
  AnalyzeState build() => const AnalyzeIdle();

  Future<void> analyze(String text) async {
    final generation = ++_generation;
    final url = classifyUrl(text.trim());
    if (url.kind == UrlKind.invalid) {
      state = const AnalyzeError('Not a valid link');
      return;
    }
    state = const AnalyzeLoading();
    final settings = ref.read(settingsProvider);
    try {
      final AnalyzeState result;
      switch (url.kind) {
        case UrlKind.youtubeVideo || UrlKind.youtubeShort:
          final info = await ref
              .read(youtubeResolverProvider)
              .analyzeVideo(url.videoId!, canMerge: ref.read(canMergeProvider));
          result = _videoState(info, settings);
        case UrlKind.youtubePlaylist:
          final info = await ref.read(youtubeResolverProvider).analyzePlaylist(url.playlistId!);
          result = AnalyzePlaylist(
            info,
            {for (final entry in info.entries) entry.videoId},
            settings.defaultQuality,
            settings.audioOnly,
          );
        case UrlKind.http:
          result = _videoState(await ref.read(httpSourceProvider).analyze(url.uri!), settings);
        case UrlKind.invalid:
          result = const AnalyzeError('Not a valid link');
      }
      if (generation == _generation) state = result;
    } catch (e) {
      if (generation == _generation) state = AnalyzeError(e.toString());
    }
  }

  AnalyzeVideo _videoState(MediaInfo info, AppSettings settings) =>
      AnalyzeVideo(info, pickFormat(info.formats, quality: settings.defaultQuality, audioOnly: settings.audioOnly));

  void selectFormat(FormatChoice format) {
    if (state case AnalyzeVideo(:final info)) state = AnalyzeVideo(info, format);
  }

  void toggleEntry(String videoId) {
    if (state case final AnalyzePlaylist s) {
      final ids = {...s.selectedIds};
      if (!ids.remove(videoId)) ids.add(videoId);
      state = s.copyWith(selectedIds: ids);
    }
  }

  void selectAll(bool selected) {
    if (state case final AnalyzePlaylist s) {
      state = s.copyWith(selectedIds: selected ? {for (final e in s.info.entries) e.videoId} : <String>{});
    }
  }

  void setQuality(String quality) {
    if (state case final AnalyzePlaylist s) state = s.copyWith(quality: quality);
  }

  void setAudioOnly(bool audioOnly) {
    if (state case final AnalyzePlaylist s) state = s.copyWith(audioOnly: audioOnly);
  }

  void reset() {
    _generation++;
    state = const AnalyzeIdle();
  }

  /// Queues the current selection and returns how many downloads were added.
  Future<int> enqueue() async {
    final settings = ref.read(settingsProvider);
    final folder = settings.downloadFolder.isEmpty ? ref.read(appPathsProvider).downloadDir : settings.downloadFolder;
    final template = settings.filenameTemplate;
    final requests = switch (state) {
      AnalyzeVideo(:final info, :final selected?) => [mediaRequest(info, selected, folder: folder, template: template)],
      AnalyzePlaylist(:final info, :final selectedIds, :final quality, :final audioOnly) => playlistRequests(
        PlaylistInfo(
          id: info.id,
          url: info.url,
          title: info.title,
          author: info.author,
          entries: [
            for (final entry in info.entries)
              if (selectedIds.contains(entry.videoId)) entry,
          ],
        ),
        folder: folder,
        template: template,
        quality: quality,
        audioOnly: audioOnly,
      ),
      _ => const <DownloadRequest>[],
    };
    if (requests.isEmpty) return 0;
    final added = await ref.read(queueManagerProvider).addAll(requests);
    reset();
    return added.length;
  }
}
