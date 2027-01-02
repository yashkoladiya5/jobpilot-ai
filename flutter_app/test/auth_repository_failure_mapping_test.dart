import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/local/auth_local_datasource.dart';
import 'package:jobpilot_ai/data/datasources/remote/auth_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/auth_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';

class _ThrowingRemote extends AuthRemoteDataSource {
  _ThrowingRemote() : super(DioClient());

  Object? loginError;
  Object? registerError;
  Object? meError;
  Map<String, dynamic> loginResponse = const {};
  Map<String, dynamic> registerResponse = const {};
  Map<String, dynamic> meResponse = const {};

  @override
  Future<Map<String, dynamic>> login(String email, String password) async {
    final error = loginError;
    if (error != null) throw error;
    return loginResponse;
  }

  @override
  Future<Map<String, dynamic>> register(
    String email,
    String password,
    String name,
  ) async {
    final error = registerError;
    if (error != null) throw error;
    return registerResponse;
  }

  @override
  Future<Map<String, dynamic>> getMe() async {
    final error = meError;
    if (error != null) throw error;
    return meResponse;
  }
}

class _MemoryLocal extends AuthLocalDataSource {
  _MemoryLocal() : super(const FlutterSecureStorage());

  String? token;
  String? refreshToken;
  String? userData;
  bool failSaveUserData = false;
  bool failSaveToken = false;
  bool failClearSession = false;
  bool failIsAuthenticated = false;
  int deleteTokenCalls = 0;

  @override
  Future<void> saveToken(String value) async {
    if (failSaveToken) throw StateError('token write failed');
    token = value;
  }

  @override
  Future<void> saveRefreshToken(String value) async {
    refreshToken = value;
  }

  @override
  Future<String?> getToken() async => token;

  @override
  Future<String?> getRefreshToken() async => refreshToken;

  @override
  Future<void> deleteToken() async {
    deleteTokenCalls++;
    token = null;
  }

  @override
  Future<void> deleteRefreshToken() async {
    refreshToken = null;
  }

  @override
  Future<void> saveUserData(String data) async {
    if (failSaveUserData) throw StateError('user write failed');
    userData = data;
  }

  @override
  Future<String?> getUserData() async => userData;

  @override
  Future<void> deleteUserData() async {
    userData = null;
  }

  @override
  Future<bool> isAuthenticated() async {
    if (failIsAuthenticated) throw StateError('storage unavailable');
    return token != null;
  }

  @override
  Future<void> clearSession() async {
    if (failClearSession) throw StateError('clear failed');
    await deleteToken();
    await deleteRefreshToken();
    await deleteUserData();
  }
}

const _userJson = {
  'id': 'u1',
  'email': 'alex@example.com',
  'name': 'Alex Doe',
};

Map<String, dynamic> _session() => const {
  'success': true,
  'message': 'ok',
  'data': {
    'user': _userJson,
    'token': 'tok-1',
  },
};

void main() {
  late _ThrowingRemote remote;
  late _MemoryLocal local;
  late AuthRepositoryImpl repository;

  setUp(() {
    remote = _ThrowingRemote();
    local = _MemoryLocal();
    repository = AuthRepositoryImpl(remote, local);
  });

  test('login maps a non-object response FormatException to a failure',
      () async {
    remote.loginError = const FormatException('Expected a JSON object');

    final result = await repository.login('alex@example.com', 'pw');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Invalid authentication response'),
      ),
    );
    expect(local.token, isNull);
  });

  test('register maps an unexpected response shape TypeError to a failure',
      () async {
    remote.registerError = TypeError();

    final result = await repository.register(
      'alex@example.com',
      'ValidP@ss1',
      'Alex',
    );

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Malformed authentication response',
      ),
    );
  });

  test('login rolls back the token when saving user data fails', () async {
    remote.loginResponse = _session();
    local.failSaveUserData = true;

    final result = await repository.login('alex@example.com', 'pw');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Failed to save session data',
      ),
    );
    expect(local.token, isNull);
    expect(local.deleteTokenCalls, 1);
  });

  test('getMe maps a local cache write failure to a cache failure', () async {
    remote.meResponse = const {
      'success': true,
      'message': 'ok',
      'data': _userJson,
    };
    local.failSaveUserData = true;

    final result = await repository.getMe();

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Failed to cache profile data',
      ),
    );
  });

  test('getMe maps a direct dio connection error to a network failure',
      () async {
    remote.meError = DioException.connectionError(
      requestOptions: RequestOptions(path: '/auth/me'),
      reason: 'offline',
    );

    final result = await repository.getMe();

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.isConnectivityRelated,
        'isConnectivityRelated',
        isTrue,
      ),
    );
  });

  test('logout reports a cache failure when clearing the session fails',
      () async {
    local.failClearSession = true;

    final result = await repository.logout();

    expect(
      result,
      isA<Left<Failure, dynamic>>().having(
        (left) => left.value.userMessage,
        'message',
        'Failed to clear session data',
      ),
    );
  });

  test('isAuthenticated returns false when storage throws', () async {
    local.failIsAuthenticated = true;

    expect(await repository.isAuthenticated(), isFalse);
  });

  test('login maps an unexpected remote error instead of rethrowing',
      () async {
    remote.loginError = StateError('unexpected transport bug');

    final result = await repository.login('alex@example.com', 'pw');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Unexpected error during authentication',
      ),
    );
    expect(local.token, isNull);
  });
}
