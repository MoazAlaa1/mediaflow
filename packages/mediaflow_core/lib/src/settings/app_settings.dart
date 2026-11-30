import '../storage/file_naming.dart';
import '../storage/json_file_store.dart';

enum ThemePreference { system, light, dark }

const defaultFilenameTemplate = '{title} [{id}] [{quality}].{ext}';
const qualityPresets = ['best', '2160p', '1440p', '1080p', '720p', '480p', '360p'];

/// User preferences. Missing or invalid stored values fall back to defaults.
class AppSettings {
  const AppSettings({
    this.theme = ThemePreference.system,
    this.downloadFolder = '',
    this.filenameTemplate = defaultFilenameTemplate,
    this.collisionPolicy = CollisionPolicy.rename,
    this.autoStart = true,
    this.defaultQuality = 'best',
    this.audioOnly = false,
    this.maxConcurrentDownloads = 3,
    this.connectionsPerDownload = 4,
    this.speedLimitKBps = 0,
    this.autoRetryAttempts = 3,
    this.stallTimeoutSeconds = 30,
    this.ffmpegPath = '',
    this.notifyOnComplete = true,
    this.notifyOnFailure = true,
  });

  factory AppSettings.fromJson(Map<String, dynamic> json) {
    const d = AppSettings();
    return AppSettings(
      theme: ThemePreference.values.asNameMap()[json['theme']] ?? d.theme,
      downloadFolder: _string(json['downloadFolder'], d.downloadFolder),
      filenameTemplate: _string(json['filenameTemplate'], d.filenameTemplate, allowEmpty: false),
      collisionPolicy: CollisionPolicy.values.asNameMap()[json['collisionPolicy']] ?? d.collisionPolicy,
      autoStart: _bool(json['autoStart'], d.autoStart),
      defaultQuality:
          qualityPresets.contains(json['defaultQuality']) ? json['defaultQuality'] as String : d.defaultQuality,
      audioOnly: _bool(json['audioOnly'], d.audioOnly),
      maxConcurrentDownloads: _int(json['maxConcurrentDownloads'], d.maxConcurrentDownloads, 1, 10),
      connectionsPerDownload: _int(json['connectionsPerDownload'], d.connectionsPerDownload, 1, 16),
      speedLimitKBps: _int(json['speedLimitKBps'], d.speedLimitKBps, 0, 1 << 30),
      autoRetryAttempts: _int(json['autoRetryAttempts'], d.autoRetryAttempts, 0, 10),
      stallTimeoutSeconds: _int(json['stallTimeoutSeconds'], d.stallTimeoutSeconds, 5, 300),
      ffmpegPath: _string(json['ffmpegPath'], d.ffmpegPath),
      notifyOnComplete: _bool(json['notifyOnComplete'], d.notifyOnComplete),
      notifyOnFailure: _bool(json['notifyOnFailure'], d.notifyOnFailure),
    );
  }

  final ThemePreference theme;

  /// Empty = the platform default chosen by the app.
  final String downloadFolder;

  /// See [renderFilename].
  final String filenameTemplate;
  final CollisionPolicy collisionPolicy;

  /// Start new downloads immediately; otherwise they are added paused.
  final bool autoStart;

  /// One of [qualityPresets].
  final String defaultQuality;
  final bool audioOnly;
  final int maxConcurrentDownloads;
  final int connectionsPerDownload;

  /// Total speed cap in KiB/s shared by all downloads; 0 = unlimited.
  final int speedLimitKBps;

  /// Times a failed download is restarted automatically before it is marked failed.
  final int autoRetryAttempts;
  final int stallTimeoutSeconds;

  /// Empty = auto-detect ffmpeg.
  final String ffmpegPath;
  final bool notifyOnComplete;
  final bool notifyOnFailure;

  AppSettings copyWith({
    ThemePreference? theme,
    String? downloadFolder,
    String? filenameTemplate,
    CollisionPolicy? collisionPolicy,
    bool? autoStart,
    String? defaultQuality,
    bool? audioOnly,
    int? maxConcurrentDownloads,
    int? connectionsPerDownload,
    int? speedLimitKBps,
    int? autoRetryAttempts,
    int? stallTimeoutSeconds,
    String? ffmpegPath,
    bool? notifyOnComplete,
    bool? notifyOnFailure,
  }) =>
      AppSettings.fromJson({
        ...toJson(),
        if (theme != null) 'theme': theme.name,
        if (downloadFolder != null) 'downloadFolder': downloadFolder,
        if (filenameTemplate != null) 'filenameTemplate': filenameTemplate,
        if (collisionPolicy != null) 'collisionPolicy': collisionPolicy.name,
        if (autoStart != null) 'autoStart': autoStart,
        if (defaultQuality != null) 'defaultQuality': defaultQuality,
        if (audioOnly != null) 'audioOnly': audioOnly,
        if (maxConcurrentDownloads != null) 'maxConcurrentDownloads': maxConcurrentDownloads,
        if (connectionsPerDownload != null) 'connectionsPerDownload': connectionsPerDownload,
        if (speedLimitKBps != null) 'speedLimitKBps': speedLimitKBps,
        if (autoRetryAttempts != null) 'autoRetryAttempts': autoRetryAttempts,
        if (stallTimeoutSeconds != null) 'stallTimeoutSeconds': stallTimeoutSeconds,
        if (ffmpegPath != null) 'ffmpegPath': ffmpegPath,
        if (notifyOnComplete != null) 'notifyOnComplete': notifyOnComplete,
        if (notifyOnFailure != null) 'notifyOnFailure': notifyOnFailure,
      });

  Map<String, dynamic> toJson() => {
        'theme': theme.name,
        'downloadFolder': downloadFolder,
        'filenameTemplate': filenameTemplate,
        'collisionPolicy': collisionPolicy.name,
        'autoStart': autoStart,
        'defaultQuality': defaultQuality,
        'audioOnly': audioOnly,
        'maxConcurrentDownloads': maxConcurrentDownloads,
        'connectionsPerDownload': connectionsPerDownload,
        'speedLimitKBps': speedLimitKBps,
        'autoRetryAttempts': autoRetryAttempts,
        'stallTimeoutSeconds': stallTimeoutSeconds,
        'ffmpegPath': ffmpegPath,
        'notifyOnComplete': notifyOnComplete,
        'notifyOnFailure': notifyOnFailure,
      };

  static String _string(Object? value, String fallback, {bool allowEmpty = true}) =>
      value is String && (allowEmpty || value.trim().isNotEmpty) ? value : fallback;

  static bool _bool(Object? value, bool fallback) => value is bool ? value : fallback;

  static int _int(Object? value, int fallback, int min, int max) => value is int ? value.clamp(min, max) : fallback;
}

/// Loads and saves [AppSettings] as a crash-safe JSON file.
class SettingsStore {
  SettingsStore(String path) : _store = JsonFileStore(path);

  final JsonFileStore _store;

  Future<AppSettings> load() async {
    final document = await _store.read();
    return document is Map<String, dynamic> ? AppSettings.fromJson(document) : const AppSettings();
  }

  Future<void> save(AppSettings settings) => _store.write(settings.toJson());
}
