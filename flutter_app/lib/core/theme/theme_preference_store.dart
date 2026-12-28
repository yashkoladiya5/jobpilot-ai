import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' show ThemeMode;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

Future<String?> _readSecureThemeMode() =>
    const FlutterSecureStorage().read(key: AppConstants.themeModeKey);

Future<void> _writeSecureThemeMode(String modeName) =>
    const FlutterSecureStorage().write(
      key: AppConstants.themeModeKey,
      value: modeName,
    );

/// Reads and writes the persisted theme preference.
///
/// The storage callbacks are injectable so the timeout and fallback paths can
/// be exercised in tests without a platform channel; the defaults talk to
/// [FlutterSecureStorage] with a bounded read so a hanging channel can never
/// delay the first frame.
class ThemePreferenceStore {
  const ThemePreferenceStore({
    this.readStoredMode = _readSecureThemeMode,
    this.writeStoredMode = _writeSecureThemeMode,
    this.timeout = const Duration(seconds: 3),
  });

  /// Returns the stored mode name, or null when nothing is stored.
  final Future<String?> Function() readStoredMode;

  /// Persists the mode name; failures are best-effort.
  final Future<void> Function(String modeName) writeStoredMode;

  /// Bound for the storage read.
  final Duration timeout;

  /// Loads the persisted preference, falling back to the system theme when
  /// storage fails, times out, or holds an unknown value.
  Future<ThemeMode> load() async {
    String? mode;
    try {
      mode = await readStoredMode().timeout(timeout);
    } catch (_) {
      // A storage failure or timeout should never block startup.
      mode = null;
    }
    return modeFromName(mode);
  }

  /// Persists [mode], ignoring storage failures so the in-memory choice
  /// always stands.
  Future<void> save(ThemeMode mode) async {
    try {
      await writeStoredMode(mode.name);
    } catch (_) {
      // Preference persistence is best-effort; the in-memory choice stands.
    }
  }

  /// Maps a stored mode name to a [ThemeMode]; unknown or missing values fall
  /// back to the system theme.
  @visibleForTesting
  static ThemeMode modeFromName(String? value) {
    return switch (value) {
      'dark' => ThemeMode.dark,
      'light' => ThemeMode.light,
      _ => ThemeMode.system,
    };
  }
}