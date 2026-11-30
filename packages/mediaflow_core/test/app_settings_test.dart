import 'dart:io';

import 'package:mediaflow_core/mediaflow_core.dart';
import 'package:path/path.dart' as p;
import 'package:test/test.dart';

void main() {
  test('round-trips through JSON', () {
    const settings = AppSettings(
      theme: ThemePreference.dark,
      downloadFolder: '/media',
      collisionPolicy: CollisionPolicy.skip,
      defaultQuality: '720p',
      maxConcurrentDownloads: 5,
      speedLimitKBps: 512,
      ffmpegPath: '/usr/bin/ffmpeg',
    );
    expect(AppSettings.fromJson(settings.toJson()).toJson(), settings.toJson());
  });

  test('falls back to defaults for missing or invalid values', () {
    final settings = AppSettings.fromJson({
      'theme': 'neon',
      'filenameTemplate': '  ',
      'defaultQuality': '9000p',
      'maxConcurrentDownloads': 99,
      'connectionsPerDownload': 0,
      'autoStart': 'yes',
    });
    expect(settings.theme, ThemePreference.system);
    expect(settings.filenameTemplate, defaultFilenameTemplate);
    expect(settings.defaultQuality, 'best');
    expect(settings.maxConcurrentDownloads, 10);
    expect(settings.connectionsPerDownload, 1);
    expect(settings.autoStart, isTrue);
  });

  test('copyWith changes only the given values', () {
    final settings = const AppSettings().copyWith(speedLimitKBps: 100, theme: ThemePreference.light);
    expect(settings.speedLimitKBps, 100);
    expect(settings.theme, ThemePreference.light);
    expect(settings.maxConcurrentDownloads, const AppSettings().maxConcurrentDownloads);
  });

  test('store loads defaults first and then what was saved', () async {
    final dir = await Directory.systemTemp.createTemp('mediaflow_settings');
    addTearDown(() => dir.delete(recursive: true));
    final store = SettingsStore(p.join(dir.path, 'settings.json'));
    expect((await store.load()).toJson(), const AppSettings().toJson());

    await store.save(const AppSettings(maxConcurrentDownloads: 7));
    expect((await SettingsStore(p.join(dir.path, 'settings.json')).load()).maxConcurrentDownloads, 7);
  });
}
