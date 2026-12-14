import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

import '../platform/file_actions.dart';
import '../state/providers.dart';
import '../ui/format.dart';

class TaskTile extends ConsumerWidget {
  const TaskTile({super.key, required this.task});

  final DownloadTask task;

  Color _statusColor(ColorScheme scheme) {
    switch (task.status) {
      case TaskStatus.downloading:
      case TaskStatus.processing:
        return scheme.primary;
      case TaskStatus.completed:
        return Colors.green;
      case TaskStatus.failed:
        return scheme.error;
      case TaskStatus.retrying:
      case TaskStatus.waitingForNetwork:
        return Colors.orange;
      case TaskStatus.queued:
      case TaskStatus.paused:
      case TaskStatus.canceled:
        return scheme.outline;
    }
  }

  Future<void> _confirmRemove(BuildContext context, QueueManager queue) async {
    var deleteFile = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setState) => AlertDialog(
          title: const Text('Remove from list?'),
          content: CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: const Text('Also delete file'),
            value: deleteFile,
            onChanged: (v) => setState(() => deleteFile = v ?? false),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Remove')),
          ],
        ),
      ),
    );
    if (confirmed == true) {
      await queue.remove(task.id, deleteFile: deleteFile);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final queue = ref.read(queueManagerProvider);
    final theme = Theme.of(context);
    final status = task.status;
    final color = _statusColor(theme.colorScheme);
    final isDownloading = status == TaskStatus.downloading;
    final indeterminate = task.fraction == null && (isDownloading || status == TaskStatus.processing);
    final showError =
        (status == TaskStatus.failed || status == TaskStatus.retrying || status == TaskStatus.waitingForNetwork) &&
        (task.error != null || task.retryAt != null);

    final canPause =
        isDownloading ||
        status == TaskStatus.queued ||
        status == TaskStatus.retrying ||
        status == TaskStatus.waitingForNetwork;

    final eta = isDownloading ? estimateRemaining(task) : null;

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    task.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleSmall,
                  ),
                ),
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    statusLabel(status),
                    style: theme.textTheme.labelSmall?.copyWith(color: color, fontWeight: FontWeight.w600),
                  ),
                ),
                const SizedBox(width: 8),
              ],
            ),
            const SizedBox(height: 10),
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: LinearProgressIndicator(
                value: indeterminate ? null : (task.fraction ?? 0),
                minHeight: 6,
                borderRadius: BorderRadius.circular(3),
              ),
            ),
            const SizedBox(height: 6),
            Wrap(
              spacing: 16,
              children: [
                Text(
                  '${formatBytes(task.receivedBytes)} / ${formatBytes(task.totalBytes)}',
                  style: theme.textTheme.bodySmall,
                ),
                if (isDownloading) Text(formatSpeed(task.bytesPerSecond), style: theme.textTheme.bodySmall),
                if (eta != null) Text('ETA ${formatDuration(eta)}', style: theme.textTheme.bodySmall),
              ],
            ),
            if (showError)
              Padding(
                padding: const EdgeInsets.only(top: 4, right: 8),
                child: Text(
                  [
                    if (task.error != null) task.error!,
                    if (task.retryAt != null) 'Retry at ${TimeOfDay.fromDateTime(task.retryAt!).format(context)}',
                  ].join(' - '),
                  style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error),
                ),
              ),
            Align(
              alignment: Alignment.centerRight,
              child: Wrap(
                children: [
                  if (canPause)
                    IconButton(tooltip: 'Pause', icon: const Icon(Icons.pause), onPressed: () => queue.pause(task.id)),
                  if (status == TaskStatus.paused)
                    IconButton(
                      tooltip: 'Resume',
                      icon: const Icon(Icons.play_arrow),
                      onPressed: () => queue.resume(task.id),
                    ),
                  if (status == TaskStatus.failed || status == TaskStatus.canceled)
                    IconButton(
                      tooltip: 'Retry',
                      icon: const Icon(Icons.refresh),
                      onPressed: () => queue.retry(task.id),
                    ),
                  if (!status.isFinished)
                    IconButton(
                      tooltip: 'Cancel',
                      icon: const Icon(Icons.close),
                      onPressed: () => queue.cancel(task.id),
                    ),
                  if (status.isFinished)
                    IconButton(
                      tooltip: 'Remove',
                      icon: const Icon(Icons.delete_outline),
                      onPressed: () => _confirmRemove(context, queue),
                    ),
                  IconButton(
                    tooltip: 'Open folder',
                    icon: const Icon(Icons.folder_open),
                    onPressed: () => revealInFolder(task.savePath),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
