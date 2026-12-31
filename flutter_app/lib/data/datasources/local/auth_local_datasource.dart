import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

@lazySingleton
class AuthLocalDataSource {
  final FlutterSecureStorage _storage;
  AuthLocalDataSource(this._storage);

  Future<void> saveToken(String token) async {
    final value = token.trim();
    if (value.isEmpty) {
      // Refuse to overwrite a valid session with an empty token.
      throw ArgumentError.value(token, 'token', 'Token cannot be blank');
    }
    await _storage.write(key: AppConstants.authTokenKey, value: value);
  }

  Future<String?> getToken() async {
    final token = await _storage.read(key: AppConstants.authTokenKey);
    final trimmed = token?.trim();
    return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
  }

  Future<void> deleteToken() async {
    await _storage.delete(key: AppConstants.authTokenKey);
  }

  Future<void> saveRefreshToken(String token) async {
    final value = token.trim();
    if (value.isEmpty) {
      // Mirror saveToken: never overwrite a valid refresh token with blank.
      throw ArgumentError.value(token, 'token', 'Token cannot be blank');
    }
    await _storage.write(key: AppConstants.refreshTokenKey, value: value);
  }

  Future<String?> getRefreshToken() async {
    final token = await _storage.read(key: AppConstants.refreshTokenKey);
    final trimmed = token?.trim();
    return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
  }

  Future<void> deleteRefreshToken() async {
    await _storage.delete(key: AppConstants.refreshTokenKey);
  }

  Future<void> saveUserData(String userData) async {
    await _storage.write(key: AppConstants.userKey, value: userData);
  }

  Future<String?> getUserData() async {
    final data = await _storage.read(key: AppConstants.userKey);
    final trimmed = data?.trim();
    return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
  }

  Future<void> deleteUserData() async {
    await _storage.delete(key: AppConstants.userKey);
  }

  Future<bool> isAuthenticated() async => (await getToken()) != null;

  /// True when both an access token and a refresh token are present, used to
  /// decide whether silent session renewal is possible.
  Future<bool> hasRefreshSession() async =>
      (await getToken()) != null && (await getRefreshToken()) != null;

  /// Clears every auth-related entry in one call so a failed or partial
  /// logout cannot leave stale credentials behind. Every key is attempted even
  /// when one delete fails; the first error is rethrown afterward.
  Future<void> clearSession() async {
    Object? firstError;
    StackTrace? firstStack;
    for (final delete in <Future<void> Function()>[
      deleteToken,
      deleteRefreshToken,
      deleteUserData,
    ]) {
      try {
        await delete();
      } catch (error, stackTrace) {
        firstError ??= error;
        firstStack ??= stackTrace;
      }
    }
    if (firstError != null) {
      Error.throwWithStackTrace(firstError, firstStack!);
    }
  }
}
