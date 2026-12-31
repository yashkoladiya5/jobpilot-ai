import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/local/auth_local_datasource.dart';

class _RecordingLocalDataSource extends AuthLocalDataSource {
  _RecordingLocalDataSource() : super(const FlutterSecureStorage());

  final List<String> deleted = [];
  Object? failDeleteOn;

  void _delete(String key) {
    deleted.add(key);
    if (failDeleteOn == key) {
      throw StateError('delete failed for $key');
    }
  }

  @override
  Future<void> deleteToken() async => _delete('token');

  @override
  Future<void> deleteRefreshToken() async => _delete('refresh');

  @override
  Future<void> deleteUserData() async => _delete('user');
}

void main() {
  group('clearSession', () {
    test('attempts every delete even when the first one throws', () async {
      final local = _RecordingLocalDataSource()..failDeleteOn = 'token';

      await expectLater(local.clearSession(), throwsStateError);

      expect(local.deleted, ['token', 'refresh', 'user']);
    });

    test('still clears later entries when a middle delete throws', () async {
      final local = _RecordingLocalDataSource()..failDeleteOn = 'refresh';

      await expectLater(local.clearSession(), throwsStateError);

      expect(local.deleted, ['token', 'refresh', 'user']);
    });

    test('completes without error when every delete succeeds', () async {
      final local = _RecordingLocalDataSource();

      await local.clearSession();

      expect(local.deleted, ['token', 'refresh', 'user']);
    });
  });

  group('token and user storage normalization', () {
    late AuthLocalDataSource local;

    setUp(() {
      FlutterSecureStorage.setMockInitialValues({});
      local = AuthLocalDataSource(const FlutterSecureStorage());
    });

    test('trims stored tokens and treats blank values as missing', () async {
      await local.saveToken('  tok-1  ');
      expect(await local.getToken(), 'tok-1');

      await local.deleteToken();
      expect(await local.getToken(), isNull);
    });

    test('rejects blank access and refresh tokens', () async {
      await expectLater(local.saveToken('   '), throwsArgumentError);
      await expectLater(local.saveRefreshToken(''), throwsArgumentError);
    });

    test('hasRefreshSession requires both access and refresh tokens', () async {
      expect(await local.hasRefreshSession(), isFalse);

      await local.saveToken('access');
      expect(await local.isAuthenticated(), isTrue);
      expect(await local.hasRefreshSession(), isFalse);

      await local.saveRefreshToken(' refresh ');
      expect(await local.hasRefreshSession(), isTrue);
      expect(await local.getRefreshToken(), 'refresh');

      await local.deleteRefreshToken();
      expect(await local.hasRefreshSession(), isFalse);
    });

    test('user data is trimmed and blank payloads read as null', () async {
      await local.saveUserData('   ');
      expect(await local.getUserData(), isNull);

      await local.saveUserData(' {"id":"u1"} ');
      expect(await local.getUserData(), '{"id":"u1"}');

      await local.deleteUserData();
      expect(await local.getUserData(), isNull);
    });
  });
}
