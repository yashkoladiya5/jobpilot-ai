import 'dart:async';

import 'package:flutter/material.dart' show ThemeMode;
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/theme/theme_preference_store.dart';

void main() {
  group('ThemePreferenceStore.modeFromName', () {
    test('maps the known names', () {
      expect(ThemePreferenceStore.modeFromName('dark'), ThemeMode.dark);
      expect(ThemePreferenceStore.modeFromName('light'), ThemeMode.light);
    });

    test('falls back to the system theme for unknown or missing values', () {
      expect(ThemePreferenceStore.modeFromName(null), ThemeMode.system);
      expect(ThemePreferenceStore.modeFromName('system'), ThemeMode.system);
      expect(ThemePreferenceStore.modeFromName('sepia'), ThemeMode.system);
      expect(ThemePreferenceStore.modeFromName(''), ThemeMode.system);
    });
  });

  group('ThemePreferenceStore.load', () {
    test('returns the stored mode', () async {
      const store = ThemePreferenceStore(readStoredMode: _readDark);
      expect(await store.load(), ThemeMode.dark);
    });

    test('falls back to the system theme when nothing is stored', () async {
      const store = ThemePreferenceStore(readStoredMode: _readNull);
      expect(await store.load(), ThemeMode.system);
    });

    test('falls back to the system theme when storage throws', () async {
      const store = ThemePreferenceStore(readStoredMode: _readThrows);
      expect(await store.load(), ThemeMode.system);
    });

    test('falls back to the system theme when the read times out', () async {
      const store = ThemePreferenceStore(
        readStoredMode: _readHangs,
        timeout: Duration(milliseconds: 50),
      );
      // The hanging read must not block startup past the bound.
      expect(await store.load().timeout(const Duration(seconds: 2)), ThemeMode.system);
    });
  });

  group('ThemePreferenceStore.save', () {
    test('persists the mode name', () async {
      final written = <String>[];
      final store = ThemePreferenceStore(
        writeStoredMode: (modeName) async {
          written.add(modeName);
        },
      );

      await store.save(ThemeMode.dark);
      await store.save(ThemeMode.light);
      await store.save(ThemeMode.system);

      expect(written, ['dark', 'light', 'system']);
    });

    test('swallows storage failures so the choice still stands', () async {
      const store = ThemePreferenceStore(writeStoredMode: _writeThrows);
      // A failure must never surface to the caller.
      await store.save(ThemeMode.dark);
    });
  });
}

Future<String?> _readDark() async => 'dark';

Future<String?> _readNull() async => null;

Future<String?> _readThrows() async => throw StateError('channel broken');

Future<String?> _readHangs() => Completer<String?>().future;

Future<void> _writeThrows(String modeName) async =>
    throw StateError('channel broken');