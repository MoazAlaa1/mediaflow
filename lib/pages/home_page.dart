import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

import '../state/analyze_controller.dart';
import '../state/providers.dart';
import '../ui/format.dart';

class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});

  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

class _HomePageState extends ConsumerState<HomePage> {
  final _url = TextEditingController();
  bool _adding = false;

  @override
  void dispose() {
    _url.dispose();
    super.dispose();
  }

  void _analyze() {
    final text = _url.text.trim();
    if (text.isEmpty) return;
    FocusScope.of(context).unfocus();
    ref.read(analyzeProvider.notifier).analyze(text);
  }

  Future<void> _paste() async {
    final text = (await Clipboard.getData(Clipboard.kTextPlain))?.text?.trim();
    if (text == null || text.isEmpty || !mounted) return;
    _url.text = text;
    _analyze();
  }

  Future<void> _download() async {
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _adding = true);
    try {
      final count = await ref.read(analyzeProvider.notifier).enqueue();
      if (count > 0) _url.clear();
      messenger.showSnackBar(SnackBar(content: Text('Added $count download${count == 1 ? '' : 's'}')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Could not add downloads: $e')));
    } finally {
      if (mounted) setState(() => _adding = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(analyzeProvider);
    final loading = state is AnalyzeLoading;
    final canDownload =
        !_adding &&
        switch (state) {
          AnalyzeVideo(:final selected) => selected != null,
          AnalyzePlaylist(:final selectedIds) => selectedIds.isNotEmpty,
          _ => false,
        };

    return Scaffold(
      appBar: AppBar(title: const Text('MediaFlow')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 900),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Paste a YouTube video, Short, playlist or direct file link.',
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _url,
                        enabled: !loading,
                        keyboardType: TextInputType.url,
                        textInputAction: TextInputAction.go,
                        onSubmitted: (_) => _analyze(),
                        decoration: InputDecoration(
                          labelText: 'Link',
                          hintText: 'https://',
                          prefixIcon: const Icon(Icons.link),
                          border: const OutlineInputBorder(),
                          suffixIcon: IconButton(
                            tooltip: 'Paste from clipboard',
                            icon: const Icon(Icons.content_paste),
                            onPressed: loading ? null : _paste,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    FilledButton.icon(
                      onPressed: loading ? null : _analyze,
                      icon: const Icon(Icons.search),
                      label: const Text('Analyze'),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                switch (state) {
                  AnalyzeIdle() => const SizedBox.shrink(),
                  AnalyzeLoading() => const Padding(
                    padding: EdgeInsets.all(32),
                    child: Center(child: CircularProgressIndicator()),
                  ),
                  AnalyzeError(:final message) => _ErrorCard(message: message),
                  final AnalyzeVideo video => _VideoCard(state: video),
                  final AnalyzePlaylist playlist => _PlaylistCard(state: playlist),
                },
                if (state is AnalyzeVideo || state is AnalyzePlaylist) ...[
                  const SizedBox(height: 16),
                  Align(
                    alignment: Alignment.centerRight,
                    child: FilledButton.icon(
                      onPressed: canDownload ? _download : null,
                      icon: _adding
                          ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.download),
                      label: const Text('Download'),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ErrorCard extends StatelessWidget {
  const _ErrorCard({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      color: scheme.errorContainer,
      child: ListTile(
        leading: Icon(Icons.error_outline, color: scheme.onErrorContainer),
        title: Text(message, style: TextStyle(color: scheme.onErrorContainer)),
      ),
    );
  }
}

class _VideoCard extends ConsumerWidget {
  const _VideoCard({required this.state});

  final AnalyzeVideo state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final info = state.info;
    final theme = Theme.of(context);
    final canMerge = ref.watch(canMergeProvider);
    final mobile = defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS;
    final details = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(info.title, style: theme.textTheme.titleMedium),
        if (info.author != null) Text(info.author!, style: theme.textTheme.bodyMedium),
        if (info.duration != null) Text(formatDuration(info.duration), style: theme.textTheme.bodySmall),
      ],
    );

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            LayoutBuilder(
              builder: (context, constraints) {
                final thumb = info.thumbnailUrl == null ? null : _Thumbnail(url: info.thumbnailUrl!);
                if (thumb == null) return details;
                if (constraints.maxWidth < 520) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [thumb, const SizedBox(height: 12), details],
                  );
                }
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(width: 240, child: thumb),
                    const SizedBox(width: 16),
                    Expanded(child: details),
                  ],
                );
              },
            ),
            const SizedBox(height: 16),
            Text('Format', style: theme.textTheme.titleSmall),
            const SizedBox(height: 8),
            if (info.formats.isEmpty)
              const Text('No downloadable formats found.')
            else
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final format in info.formats)
                    ChoiceChip(
                      avatar: Icon(format.isAudioOnly ? Icons.audiotrack : Icons.movie_outlined, size: 18),
                      label: Text(
                        [
                          format.label,
                          format.extension.toUpperCase(),
                          if (format.sizeBytes != null) formatBytes(format.sizeBytes),
                        ].join(' · '),
                      ),
                      selected: identical(format, state.selected),
                      onSelected: (_) => ref.read(analyzeProvider.notifier).selectFormat(format),
                    ),
                ],
              ),
            if (!canMerge && info.provider == 'youtube') ...[
              const SizedBox(height: 12),
              Text(
                mobile
                    ? 'On mobile, YouTube videos download as 360p with sound or as audio only.'
                    : 'HD formats need ffmpeg. Install it or set its path in Settings to unlock them.',
                style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Thumbnail extends StatelessWidget {
  const _Thumbnail({required this.url});

  final String url;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: AspectRatio(
        aspectRatio: 16 / 9,
        child: Image.network(
          url,
          fit: BoxFit.cover,
          errorBuilder: (context, error, stack) => ColoredBox(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: const Center(child: Icon(Icons.image_not_supported_outlined)),
          ),
        ),
      ),
    );
  }
}

class _PlaylistCard extends ConsumerWidget {
  const _PlaylistCard({required this.state});

  final AnalyzePlaylist state;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final info = state.info;
    final theme = Theme.of(context);
    final controller = ref.read(analyzeProvider.notifier);
    final allSelected = state.selectedIds.length == info.entries.length;

    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(info.title, style: theme.textTheme.titleMedium),
                  Text(
                    [
                      if (info.author != null) info.author!,
                      '${info.entries.length} videos',
                      '${state.selectedIds.length} selected',
                    ].join(' · '),
                    style: theme.textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 16,
                    runSpacing: 8,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      DropdownButton<String>(
                        value: state.quality,
                        onChanged: state.audioOnly
                            ? null
                            : (q) {
                                if (q != null) controller.setQuality(q);
                              },
                        items: [
                          for (final q in qualityPresets)
                            DropdownMenuItem(value: q, child: Text(q == 'best' ? 'Best quality' : q)),
                        ],
                      ),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Switch(value: state.audioOnly, onChanged: controller.setAudioOnly),
                          const SizedBox(width: 8),
                          const Text('Audio only'),
                        ],
                      ),
                      TextButton(
                        onPressed: () => controller.selectAll(!allSelected),
                        child: Text(allSelected ? 'Select none' : 'Select all'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const Divider(),
            for (final entry in info.entries)
              CheckboxListTile(
                value: state.selectedIds.contains(entry.videoId),
                onChanged: (_) => controller.toggleEntry(entry.videoId),
                controlAffinity: ListTileControlAffinity.leading,
                title: Text(entry.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                subtitle: Text([if (entry.author != null) entry.author!, formatDuration(entry.duration)].join(' · ')),
              ),
          ],
        ),
      ),
    );
  }
}
