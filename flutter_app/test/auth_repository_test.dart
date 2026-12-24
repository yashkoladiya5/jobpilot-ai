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

class FakeAuthRemoteDataSource extends AuthRemoteDataSource {
  FakeAuthRemoteDataSource() : super(DioClient());

  Map<String, dynamic> loginResponse = const {};
  Map<String, dynamic> registerResponse = const {};
  Map<String, dynamic> meResponse = const {};
  Object? loginError;
  Object? meError;
  String? lastLoginEmail;
  String? lastLoginPassword;
  String? lastRegisterName;

  @override
  Future<Map<String, dynamic>> login(String email, String password) async {
    lastLoginEmail = email;
    lastLoginPassword = password;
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
    lastRegisterName = name;
    return registerResponse;
  }

  @override
  Future<Map<String, dynamic>> getMe() async {
    final error = meError;
    if (error != null) throw error;
    return meResponse;
  }
}

const userJson = {
  'id': 'u1',
  'email': 'alex@example.com',
  'name': 'Alex Doe',
  'createdAt': '2026-01-01T00:00:00.000Z',
};

Map<String, dynamic> sessionEnvelope({String? token = 'tok-123'}) => {
      'success': true,
      'message': 'ok',
      'data': {
        'user': userJson,
        if (token != null) 'token': token,
      },
    };

void main() {
  late FakeAuthRemoteDataSource remote;
  late AuthLocalDataSource local;
  late AuthRepositoryImpl repository;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    remote = FakeAuthRemoteDataSource();
    local = AuthLocalDataSource(const FlutterSecureStorage());
    repository = AuthRepositoryImpl(remote, local);
  });

  test('login trims the email, persists the session and returns the user',
      () async {
    remote.loginResponse = sessionEnvelope();

    final result =
        await repository.login('  Alex@Example.com  ', 'sup3r-secret');

    expect(result, isA<Right<Failure, User>>());
    final user = result.getOrElse(() => throw StateError('no user'));
    expect(user.id, 'u1');
    expect(user.name, 'Alex Doe');
    // The repository trims; the data source owns case normalization.
    expect(remote.lastLoginEmail, 'Alex@Example.com');
    expect(remote.lastLoginPassword, 'sup3r-secret');
    expect(await local.getToken(), 'tok-123');
    expect(await local.getUserData(), contains('Alex Doe'));
  });

  test('login rejects a response without a token and saves nothing', () async {
    remote.loginResponse = sessionEnvelope(token: null);

    final result = await repository.login('alex@example.com', 'pw');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Malformed authentication response',
      ),
    );
    expect(await local.getToken(), isNull);
  });

  test('login maps transport errors to a connectivity failure', () async {
    remote.loginError = DioException.connectionError(
      requestOptions: RequestOptions(path: '/auth/login'),
      reason: 'offline',
    );

    final result = await repository.login('alex@example.com', 'pw');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.isConnectivityRelated,
        'isConnectivityRelated',
        isTrue,
      ),
    );
  });

  test('register persists the new session', () async {
    remote.registerResponse = sessionEnvelope();

    final result = await repository.register(
      'alex@example.com',
      'sup3r-secret',
      '  Alex Doe  ',
    );

    expect(result.isRight(), isTrue);
    expect(remote.lastRegisterName, 'Alex Doe');
    expect(await local.getToken(), 'tok-123');
  });

  test('getMe returns the profile and caches it locally', () async {
    remote.meResponse = {
      'success': true,
      'message': 'ok',
      'data': userJson,
    };

    final result = await repository.getMe();

    expect(result.getOrElse(() => throw StateError('no user')).email,
        'alex@example.com');
    expect(await local.getUserData(), contains('alex@example.com'));
  });

  test('getMe surfaces an envelope failure without caching', () async {
    remote.meResponse = {
      'success': false,
      'message': 'Account is disabled',
      'data': null,
    };

    final result = await repository.getMe();

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Account is disabled',
      ),
    );
    expect(await local.getUserData(), isNull);
  });

  test('logout clears token and cached user data', () async {
    await local.saveToken('tok-123');
    await local.saveUserData('{"id":"u1"}');

    final result = await repository.logout();

    expect(result.isRight(), isTrue);
    expect(await local.getToken(), isNull);
    expect(await local.getUserData(), isNull);
  });

  test('isAuthenticated mirrors the stored token', () async {
    expect(await repository.isAuthenticated(), isFalse);
    await local.saveToken('tok-123');
    expect(await repository.isAuthenticated(), isTrue);
  });
}
