import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mediaflow_core/mediaflow_core.dart';

import 'state/providers.dart';
import 'ui/shell.dart';
import 'ui/theme.dart';

class MediaFlowApp extends ConsumerWidget {
  const MediaFlowApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final preference = ref.watch(settingsProvider.select((s) => s.theme));
    return MaterialApp(
      title: 'MediaFlow',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      themeMode: switch (preference) {
        ThemePreference.system => ThemeMode.system,
        ThemePreference.light => ThemeMode.light,
        ThemePreference.dark => ThemeMode.dark,
      },
      home: const AppShell(),
    );
  }
}
