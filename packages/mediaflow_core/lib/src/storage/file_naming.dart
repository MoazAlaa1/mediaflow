import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as p;

/// What to do when the target file already exists.
enum CollisionPolicy { rename, overwrite, skip }

final _placeholder = RegExp(r'\{(\w+)\}');
final _emptyBrackets = RegExp(r'\[\s*\]|\(\s*\)');
final _control = RegExp(r'[\x00-\x1f\x7f]');
final _illegal = RegExp(r'[:"/\\|?*<>]');
const _replacements = {':': ' -', '"': "'", '/': '-', '\\': '-', '|': '-', '?': '', '*': '', '<': '', '>': ''};
final _reserved = RegExp(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$', caseSensitive: false);
final _bareExtension = RegExp(r'^\.\w{1,9}$');

/// Renders a template such as `{playlist}/{index} - {title}.{ext}` into a relative path.
///
/// `/` in the template creates sub-folders; values never do. Missing values render
/// empty and the brackets around them are dropped.
String renderFilename(String template, Map<String, Object?> values) {
  final segments = template.split(RegExp(r'[/\\]'));
  final parts = <String>[];
  for (var i = 0; i < segments.length; i++) {
    final text = segments[i]
        .replaceAllMapped(_placeholder, (m) => values[m[1]]?.toString() ?? '')
        .replaceAll(_emptyBrackets, '');
    final isFile = i == segments.length - 1;
    if (!isFile && text.trim().isEmpty) continue;
    parts.add(sanitizeFilename(text));
  }
  return p.joinAll(parts);
}

/// Makes [name] a valid file name on Windows, macOS, Linux, Android and iOS.
///
/// [maxBytes] leaves room for `.part` suffixes under the common 255-byte limit.
String sanitizeFilename(String name, {int maxBytes = 200}) {
  var s = name
      .replaceAll(_control, '')
      .replaceAllMapped(_illegal, (m) => _replacements[m[0]]!)
      .replaceAll(RegExp(r'\s+'), ' ')
      .replaceFirstMapped(RegExp(r'\s+(\.[^.\s]+)$'), (m) => m[1]!)
      .trim();
  if (_bareExtension.hasMatch(s)) s = 'download$s';
  // Leading dots hide files and leading dashes look like options; Windows drops trailing dots.
  s = s.replaceFirst(RegExp(r'^[\s.\-_]+'), '').replaceFirst(RegExp(r'[\s.]+$'), '');
  if (s.isEmpty) return 'download';
  final dot = s.indexOf('.');
  if (_reserved.hasMatch(dot < 0 ? s : s.substring(0, dot))) s = '_$s';
  return _truncate(s, maxBytes);
}

String _truncate(String s, int maxBytes) {
  if (utf8.encode(s).length <= maxBytes) return s;
  final dot = s.lastIndexOf('.');
  final ext = dot > 0 && s.length - dot <= 10 ? s.substring(dot) : '';
  final budget = maxBytes - utf8.encode(ext).length;
  final stem = StringBuffer();
  var used = 0;
  for (final rune in s.substring(0, s.length - ext.length).runes) {
    final size = utf8.encode(String.fromCharCode(rune)).length;
    if (used + size > budget) break;
    stem.writeCharCode(rune);
    used += size;
  }
  return '${stem.toString().trimRight()}$ext';
}

/// Returns where to save [path] under [policy], or null when the download should be skipped.
///
/// [taken] holds paths claimed by other unfinished downloads; they are never
/// overwritten, so `overwrite` falls back to renaming for them.
Future<String?> resolveCollision(String path, CollisionPolicy policy, {Iterable<String> taken = const []}) async {
  final claimed = {for (final t in taken) p.canonicalize(t)};
  bool isClaimed(String candidate) => claimed.contains(p.canonicalize(candidate));
  Future<bool> inUse(String candidate) async => isClaimed(candidate) || await File(candidate).exists();

  if (!await inUse(path)) return path;
  switch (policy) {
    case CollisionPolicy.skip:
      return null;
    case CollisionPolicy.overwrite when !isClaimed(path):
      return path;
    case CollisionPolicy.overwrite:
    case CollisionPolicy.rename:
      final base = p.withoutExtension(path);
      final ext = p.extension(path);
      for (var i = 1;; i++) {
        final candidate = '$base ($i)$ext';
        if (!await inUse(candidate)) return candidate;
      }
  }
}
