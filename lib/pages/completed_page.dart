import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;

import '../platform/file_actions.dart';
import '../state/providers.dart';
import '../ui/format.dart';

const _audioExtensions = {'mp3', 'm4a', 'aac', 'opus', 'ogg', 'wav', 'flac', 'weba'};
const _videoExtensions = {'mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'm4v', '3gp'};

IconData _iconFor(String path) {
  final ext = p.extension(path).replaceFirst('.', '').toLowerCase();
  if (_audioExtensions.contains(ext)) return Icons.audiotrack;
  if (_videoExtensions.contains(ext)) return Icons.movie;
  return Icons.insert_drive_file;
}

String _formatDate(DateTime? date) {
  if (date == null) return '';
  final d = date.toLocal();
  String two(int v) => v.toString().padLeft(2, '0');
  return '${d.year}-${two(d.month)}-${two(d.day)} ${two(d.hour)}:${two(d.minute)}';
}

enum _Action { open, reveal, remove, delete }

class CompletedPage extends ConsumerStatefulWidget {
  const CompletedPage({super.key});

  @override
  ConsumerState<CompletedPage> createState() => _CompletedPageState();
}

class _CompletedPageState extends ConsumerState<CompletedPage> {
  String _query = '';

  Future<bool> _confirm(String title, String message, String action) async {
    final result = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: Text(action)),
        ],
      ),
    );
    return result ?? false;
  }

  Future<void> _clearList(List<DownloadTask> tasks) async {
    final ok = await _confirm(
      'Clear list',
      'Remove all completed downloads from the list? The files stay on your device.',
      'Clear',
    );
    if (!ok) return;
    final queue = ref.read(queueManagerProvider);
    for (final task in tasks) {
      await queue.remove(task.id);
    }
  }

  Future<void> _onAction(_Action action, DownloadTask task) async {
    final queue = ref.read(queueManagerProvider);
    switch (action) {
      case _Action.open:
        await openFile(task.savePath);
      case _Action.reveal:
        await revealInFolder(task.savePath);
      case _Action.remove:
        await queue.remove(task.id);
      case _Action.delete:
        final ok = await _confirm(
          'Delete file',
          'Delete "${p.basename(task.savePath)}" from your device? This cannot be undone.',
          'Delete',
        );
        if (ok) await queue.remove(task.id, deleteFile: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final all = ref.watch(completedTasksProvider);
    final q = _query.trim().toLowerCase();
    final tasks = q.isEmpty ? all : all.where((t) => t.title.toLowerCase().contains(q)).toList();
    final theme = Theme.of(context);

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text('Completed', style: theme.textTheme.headlineSmall),
              const Spacer(),
              SizedBox(
                width: 260,
                child: TextField(
                  decoration: const InputDecoration(
                    hintText: 'Search by title',
                    prefixIcon: Icon(Icons.search),
                    isDense: true,
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (value) => setState(() => _query = value),
                ),
              ),
              const SizedBox(width: 12),
              OutlinedButton.icon(
                onPressed: all.isEmpty ? null : () => _clearList(all),
                icon: const Icon(Icons.clear_all),
                label: const Text('Clear list'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: tasks.isEmpty
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.download_done, size: 56, color: theme.colorScheme.outline),
                        const SizedBox(height: 12),
                        Text(
                          all.isEmpty ? 'No completed downloads yet' : 'No downloads match your search',
                          style: theme.textTheme.titleMedium?.copyWith(color: theme.colorScheme.outline),
                        ),
                      ],
                    ),
                  )
                : ListView.builder(
                    itemCount: tasks.length,
                    itemBuilder: (context, index) {
                      final task = tasks[index];
                      final date = _formatDate(task.completedAt);
                      final size = formatBytes(task.totalBytes ?? task.receivedBytes);
                      return ListTile(
                        leading: Icon(_iconFor(task.savePath)),
                        title: Text(task.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(
                          '${p.basename(task.savePath)}\n$size${date.isEmpty ? '' : '  •  $date'}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        isThreeLine: true,
                        onTap: () => openFile(task.savePath),
                        trailing: PopupMenuButton<_Action>(
                          onSelected: (action) => _onAction(action, task),
                          itemBuilder: (context) => const [
                            PopupMenuItem(value: _Action.open, child: Text('Open')),
                            PopupMenuItem(value: _Action.reveal, child: Text('Show in folder')),
                            PopupMenuItem(value: _Action.remove, child: Text('Remove from list')),
                            PopupMenuItem(value: _Action.delete, child: Text('Delete file')),
                          ],
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
