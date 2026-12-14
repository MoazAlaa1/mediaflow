import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

import '../state/providers.dart';
import '../widgets/task_tile.dart';

class DownloadsPage extends ConsumerWidget {
  const DownloadsPage({super.key});

  /// Groups tasks by groupKey, keeping the order of first appearance.
  /// Entries are either a single [DownloadTask] or a list of tasks sharing a groupId.
  List<Object> _group(List<DownloadTask> tasks) {
    final entries = <Object>[];
    final groups = <String, List<DownloadTask>>{};
    for (final t in tasks) {
      if (t.groupId == null) {
        entries.add(t);
        continue;
      }
      final list = groups[t.groupKey];
      if (list == null) {
        final created = <DownloadTask>[t];
        groups[t.groupKey] = created;
        entries.add(created);
      } else {
        list.add(t);
      }
    }
    return entries;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tasks = ref.watch(activeTasksProvider);
    final all = ref.watch(tasksProvider).valueOrNull ?? tasks;
    final queue = ref.read(queueManagerProvider);
    final entries = _group(tasks);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Downloads'),
        actions: [
          TextButton.icon(
            onPressed: queue.pauseAll,
            icon: const Icon(Icons.pause_circle_outline),
            label: const Text('Pause all'),
          ),
          TextButton.icon(
            onPressed: queue.resumeAll,
            icon: const Icon(Icons.play_circle_outline),
            label: const Text('Resume all'),
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: entries.isEmpty
          ? Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.download_done, size: 64, color: Theme.of(context).colorScheme.outline),
                  const SizedBox(height: 12),
                  const Text('No active downloads'),
                ],
              ),
            )
          : ListView.builder(
              padding: const EdgeInsets.symmetric(vertical: 8),
              itemCount: entries.length,
              itemBuilder: (context, i) {
                final entry = entries[i];
                if (entry is DownloadTask) {
                  return TaskTile(key: ValueKey(entry.id), task: entry);
                }
                final group = entry as List<DownloadTask>;
                final key = group.first.groupKey;
                final members = all.where((t) => t.groupId != null && t.groupKey == key);
                final done = members.where((t) => t.status == TaskStatus.completed).length;
                return Card(
                  margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  clipBehavior: Clip.antiAlias,
                  child: ExpansionTile(
                    key: PageStorageKey<String>('group-$key'),
                    initiallyExpanded: true,
                    title: Text(group.first.groupTitle ?? 'Playlist', maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text('$done/${members.length} done'),
                    children: [for (final t in group) TaskTile(key: ValueKey(t.id), task: t)],
                  ),
                );
              },
            ),
    );
  }
}
