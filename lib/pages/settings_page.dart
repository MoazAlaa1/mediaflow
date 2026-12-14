import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

import '../platform/file_actions.dart';
import '../state/providers.dart';

class SettingsPage extends ConsumerWidget {
  const SettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsProvider);
    final paths = ref.watch(appPathsProvider);
    final ffmpeg = ref.watch(ffmpegPathProvider);
    final isMobile = Platform.isAndroid || Platform.isIOS;
    void update(AppSettings Function(AppSettings s) change) => ref.read(settingsProvider.notifier).update(change);

    final folder = settings.downloadFolder.isEmpty ? paths.downloadDir : settings.downloadFolder;

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 800),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            children: [
              const _SectionHeader('Appearance'),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: SegmentedButton<ThemePreference>(
                  segments: const [
                    ButtonSegment(
                      value: ThemePreference.system,
                      label: Text('System'),
                      icon: Icon(Icons.brightness_auto),
                    ),
                    ButtonSegment(value: ThemePreference.light, label: Text('Light'), icon: Icon(Icons.light_mode)),
                    ButtonSegment(value: ThemePreference.dark, label: Text('Dark'), icon: Icon(Icons.dark_mode)),
                  ],
                  selected: {settings.theme},
                  onSelectionChanged: (v) => update((s) => s.copyWith(theme: v.first)),
                ),
              ),
              const _SectionHeader('Downloads'),
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Download folder'),
                subtitle: Text(folder, maxLines: 2, overflow: TextOverflow.ellipsis),
                trailing: OutlinedButton.icon(
                  icon: const Icon(Icons.folder_open),
                  label: const Text('Change'),
                  onPressed: () async {
                    final picked = await pickFolder(initialDirectory: folder);
                    if (picked != null && picked.isNotEmpty) update((s) => s.copyWith(downloadFolder: picked));
                  },
                ),
              ),
              _CommitField(
                label: 'Filename template',
                value: settings.filenameTemplate,
                helper: 'Placeholders: {title} {id} {author} {quality} {ext} {playlist} {index}',
                suffix: IconButton(
                  tooltip: 'Reset to default',
                  icon: const Icon(Icons.restart_alt),
                  onPressed: () => update((s) => s.copyWith(filenameTemplate: defaultFilenameTemplate)),
                ),
                onCommit: (text) {
                  if (text.trim().isNotEmpty) update((s) => s.copyWith(filenameTemplate: text.trim()));
                },
              ),
              const SizedBox(height: 8),
              _DropdownTile<CollisionPolicy>(
                title: 'If the file already exists',
                value: settings.collisionPolicy,
                items: CollisionPolicy.values,
                label: (p) => switch (p) {
                  CollisionPolicy.rename => 'Rename',
                  CollisionPolicy.overwrite => 'Overwrite',
                  CollisionPolicy.skip => 'Skip',
                },
                onChanged: (v) => update((s) => s.copyWith(collisionPolicy: v)),
              ),
              _DropdownTile<String>(
                title: 'Default quality',
                value: settings.defaultQuality,
                items: qualityPresets,
                label: (q) => q,
                onChanged: (v) => update((s) => s.copyWith(defaultQuality: v)),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Audio only by default'),
                value: settings.audioOnly,
                onChanged: (v) => update((s) => s.copyWith(audioOnly: v)),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Start downloads automatically'),
                subtitle: const Text('When off, new downloads are added paused'),
                value: settings.autoStart,
                onChanged: (v) => update((s) => s.copyWith(autoStart: v)),
              ),
              const _SectionHeader('Performance'),
              _SliderTile(
                title: 'Max concurrent downloads',
                value: settings.maxConcurrentDownloads,
                min: 1,
                max: 10,
                onChanged: (v) => update((s) => s.copyWith(maxConcurrentDownloads: v)),
              ),
              _SliderTile(
                title: 'Connections per download',
                value: settings.connectionsPerDownload,
                min: 1,
                max: 16,
                onChanged: (v) => update((s) => s.copyWith(connectionsPerDownload: v)),
              ),
              _CommitField(
                label: 'Speed limit (KB/s, 0 = unlimited)',
                value: settings.speedLimitKBps.toString(),
                keyboardType: TextInputType.number,
                onCommit: (text) {
                  final v = int.tryParse(text.trim());
                  if (v != null && v >= 0) update((s) => s.copyWith(speedLimitKBps: v));
                },
              ),
              _SliderTile(
                title: 'Auto-retry attempts',
                value: settings.autoRetryAttempts,
                min: 0,
                max: 10,
                onChanged: (v) => update((s) => s.copyWith(autoRetryAttempts: v)),
              ),
              _SliderTile(
                title: 'Stall timeout (seconds)',
                value: settings.stallTimeoutSeconds,
                min: 10,
                max: 300,
                step: 10,
                onChanged: (v) => update((s) => s.copyWith(stallTimeoutSeconds: v)),
              ),
              if (!isMobile) ...[
                const _SectionHeader('ffmpeg'),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    ffmpeg.valueOrNull != null ? Icons.check_circle : Icons.warning_amber,
                    color: ffmpeg.valueOrNull != null ? Colors.green : Theme.of(context).colorScheme.error,
                  ),
                  title: Text(
                    ffmpeg.when(
                      data: (path) => path ?? 'Not found — HD merge disabled',
                      loading: () => 'Detecting…',
                      error: (_, __) => 'Not found — HD merge disabled',
                    ),
                  ),
                  subtitle: const Text('Needed to merge separate video and audio streams'),
                ),
                _CommitField(
                  label: 'ffmpeg path (empty = auto-detect)',
                  value: settings.ffmpegPath,
                  onCommit: (text) => update((s) => s.copyWith(ffmpegPath: text.trim())),
                ),
              ],
              const _SectionHeader('Notifications'),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Notify when a download completes'),
                value: settings.notifyOnComplete,
                onChanged: (v) => update((s) => s.copyWith(notifyOnComplete: v)),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Notify when a download fails'),
                value: settings.notifyOnFailure,
                onChanged: (v) => update((s) => s.copyWith(notifyOnFailure: v)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 20, bottom: 4),
    child: Text(
      text,
      style: Theme.of(context).textTheme.titleMedium?.copyWith(color: Theme.of(context).colorScheme.primary),
    ),
  );
}

class _DropdownTile<T> extends StatelessWidget {
  const _DropdownTile({
    required this.title,
    required this.value,
    required this.items,
    required this.label,
    required this.onChanged,
  });

  final String title;
  final T value;
  final List<T> items;
  final String Function(T) label;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(title),
    trailing: DropdownButton<T>(
      value: value,
      items: [for (final item in items) DropdownMenuItem(value: item, child: Text(label(item)))],
      onChanged: (v) {
        if (v != null) onChanged(v);
      },
    ),
  );
}

/// Integer slider that shows the value live while dragging and commits it when the drag ends.
class _SliderTile extends StatefulWidget {
  const _SliderTile({
    required this.title,
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
    this.step = 1,
  });

  final String title;
  final int value;
  final int min;
  final int max;
  final int step;
  final ValueChanged<int> onChanged;

  @override
  State<_SliderTile> createState() => _SliderTileState();
}

class _SliderTileState extends State<_SliderTile> {
  double? _dragging;

  @override
  Widget build(BuildContext context) {
    final current = (_dragging ?? widget.value.toDouble()).clamp(widget.min.toDouble(), widget.max.toDouble());
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text('${widget.title}: ${current.round()}'),
      subtitle: Slider(
        value: current,
        min: widget.min.toDouble(),
        max: widget.max.toDouble(),
        divisions: (widget.max - widget.min) ~/ widget.step,
        label: '${current.round()}',
        onChanged: (v) => setState(() => _dragging = v),
        onChangeEnd: (v) {
          setState(() => _dragging = null);
          widget.onChanged(v.round());
        },
      ),
    );
  }
}

/// Text field that reports its text on submit or when it loses focus, and follows external value changes.
class _CommitField extends StatefulWidget {
  const _CommitField({
    required this.label,
    required this.value,
    required this.onCommit,
    this.helper,
    this.suffix,
    this.keyboardType,
  });

  final String label;
  final String value;
  final String? helper;
  final Widget? suffix;
  final TextInputType? keyboardType;
  final ValueChanged<String> onCommit;

  @override
  State<_CommitField> createState() => _CommitFieldState();
}

class _CommitFieldState extends State<_CommitField> {
  late final TextEditingController _controller = TextEditingController(text: widget.value);
  late final FocusNode _focus = FocusNode()..addListener(_onFocus);

  void _onFocus() {
    if (!_focus.hasFocus) _commit();
  }

  void _commit() {
    if (_controller.text != widget.value) widget.onCommit(_controller.text);
  }

  @override
  void didUpdateWidget(_CommitField old) {
    super.didUpdateWidget(old);
    if (widget.value != old.value && widget.value != _controller.text) _controller.text = widget.value;
  }

  @override
  void dispose() {
    _focus.dispose();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
    controller: _controller,
    focusNode: _focus,
    keyboardType: widget.keyboardType,
    decoration: InputDecoration(
      labelText: widget.label,
      helperText: widget.helper,
      helperMaxLines: 3,
      suffixIcon: widget.suffix,
      border: const OutlineInputBorder(),
    ),
    onSubmitted: (_) => _commit(),
  );
}
