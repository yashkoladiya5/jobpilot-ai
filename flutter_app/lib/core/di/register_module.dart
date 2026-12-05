import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';

/// Module for registering third-party dependencies with Injectable.
/// This module allows Injectable to recognize and provide external packages.
@module
abstract class RegisterModule {
  /// Provides a singleton instance of FlutterSecureStorage for secure local storage.
  ///
  /// Uses the plugin's defaults, which back Android storage with
  /// EncryptedSharedPreferences and iOS storage with the Keychain so token
  /// material is never persisted in plain text.
  @lazySingleton
  FlutterSecureStorage get secureStorage => const FlutterSecureStorage(
        // Persist web tokens in a dedicated encrypted IndexedDB instead of the
        // shared default so app data stays isolated per deployment.
        webOptions: WebOptions(
          dbName: 'jobpilot_secure',
          publicKey: 'jobpilot_public_key',
        ),
      );
}
