import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';

/// Module for registering third-party dependencies with Injectable.
/// This module allows Injectable to recognize and provide external packages.
@module
abstract class RegisterModule {
  /// Provides a singleton instance of FlutterSecureStorage for secure local storage.
  ///
  /// On Android the shared-preferences-backed implementation is replaced with
  /// EncryptedSharedPreferences so token material is not stored in plain text.
  @lazySingleton
  FlutterSecureStorage get secureStorage => const FlutterSecureStorage(
        aOptions: AndroidOptions(encryptedSharedPreferences: true),
        iOptions: IOSOptions(
          accessibility: KeychainAccessibility.afterFirstUnlock,
        ),
      );
}
