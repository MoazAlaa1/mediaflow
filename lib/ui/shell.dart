import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../pages/about_page.dart';
import '../pages/completed_page.dart';
import '../pages/downloads_page.dart';
import '../pages/home_page.dart';
import '../pages/settings_page.dart';
import '../state/providers.dart';

class _Destination {
  const _Destination(this.label, this.icon, this.selectedIcon);

  final String label;
  final IconData icon;
  final IconData selectedIcon;
}

const _destinations = [
  _Destination('Home', Icons.home_outlined, Icons.home),
  _Destination('Downloads', Icons.download_outlined, Icons.download),
  _Destination('Completed', Icons.check_circle_outline, Icons.check_circle),
  _Destination('Settings', Icons.settings_outlined, Icons.settings),
  _Destination('About', Icons.info_outline, Icons.info),
];

const _downloadsIndex = 1;

class AppShell extends StatefulWidget {
  const AppShell({super.key});

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  int _index = 0;

  void _select(int index) => setState(() => _index = index);

  Widget _icon(_Destination d, int i, {required bool selected}) {
    final icon = Icon(selected ? d.selectedIcon : d.icon);
    if (i != _downloadsIndex) return icon;
    return Consumer(
      builder: (context, ref, _) {
        final count = ref.watch(activeTasksProvider).length;
        return Badge(isLabelVisible: count > 0, label: Text('$count'), child: icon);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 840;
    final extended = MediaQuery.sizeOf(context).width >= 1200;
    final body = IndexedStack(
      index: _index,
      children: const [HomePage(), DownloadsPage(), CompletedPage(), SettingsPage(), AboutPage()],
    );

    return Scaffold(
      body: SafeArea(
        child: wide
            ? Row(
                children: [
                  NavigationRail(
                    extended: extended,
                    selectedIndex: _index,
                    onDestinationSelected: _select,
                    labelType: extended ? NavigationRailLabelType.none : NavigationRailLabelType.all,
                    leading: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 16),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.play_circle_fill, size: 32, color: Theme.of(context).colorScheme.primary),
                          if (extended) ...[
                            const SizedBox(width: 12),
                            Text('MediaFlow', style: Theme.of(context).textTheme.titleLarge),
                          ],
                        ],
                      ),
                    ),
                    destinations: [
                      for (var i = 0; i < _destinations.length; i++)
                        NavigationRailDestination(
                          icon: _icon(_destinations[i], i, selected: false),
                          selectedIcon: _icon(_destinations[i], i, selected: true),
                          label: Text(_destinations[i].label),
                        ),
                    ],
                  ),
                  const VerticalDivider(width: 1),
                  Expanded(child: body),
                ],
              )
            : body,
      ),
      bottomNavigationBar: wide
          ? null
          : NavigationBar(
              selectedIndex: _index,
              onDestinationSelected: _select,
              destinations: [
                for (var i = 0; i < _destinations.length; i++)
                  NavigationDestination(
                    icon: _icon(_destinations[i], i, selected: false),
                    selectedIcon: _icon(_destinations[i], i, selected: true),
                    label: _destinations[i].label,
                  ),
              ],
            ),
    );
  }
}
