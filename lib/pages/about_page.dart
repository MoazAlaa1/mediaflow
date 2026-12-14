import 'package:flutter/material.dart';

const appVersion = '1.0.0';

const _features = <(IconData, String)>[
  (Icons.restart_alt, 'Resumable downloads that survive network drops, crashes and restarts'),
  (Icons.smart_display_outlined, 'YouTube videos, shorts and playlists'),
  (Icons.merge_type, 'HD quality with ffmpeg merge on desktop'),
  (Icons.call_split, 'Parallel segments for faster downloads'),
  (Icons.speed, 'Configurable speed limit'),
  (Icons.devices, 'Cross-platform: Windows, macOS, Linux, Android and iOS'),
];

class AboutPage extends StatelessWidget {
  const AboutPage({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 640),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('MediaFlow', style: theme.textTheme.headlineMedium),
                const SizedBox(height: 4),
                Text('Version $appVersion', style: theme.textTheme.titleSmall),
                const SizedBox(height: 16),
                Text(
                  'A fast, reliable downloader for online video and files. Downloads pick up exactly where they '
                  'left off, whatever happens to your connection or device.',
                  style: theme.textTheme.bodyLarge,
                ),
                const SizedBox(height: 24),
                Text('Features', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                for (final (icon, text) in _features)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(icon, color: theme.colorScheme.primary),
                    title: Text(text),
                  ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed: () =>
                      showLicensePage(context: context, applicationName: 'MediaFlow', applicationVersion: appVersion),
                  icon: const Icon(Icons.description_outlined),
                  label: const Text('Licenses'),
                ),
                const SizedBox(height: 24),
                Text(
                  'Only download content you own or have permission to download. Respect the rights of content '
                  "owners and YouTube's Terms of Service.",
                  style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
