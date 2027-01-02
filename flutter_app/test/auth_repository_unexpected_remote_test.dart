import 'package:dartz/dartz.dart';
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

  Object? error;

  @override
  Future<Map<String, dynamic>> login(String email, String password) async {
    if (error != null) throw error!;
    return const {};
  }

  @override
  Future<Map<String, dynamic>> register(
    String email,
    String password,
    String name,
  ) async {
    if (error != null) throw error!;
    return const {};
  }
}

class _MemoryLocal extends AuthLocalDataSource {
  _MemoryLocal() : super(const FlutterSecureStorage());

  String? token;

  @override
  Future<void> saveToken(String value) async => token = value;

  @override
  Future<void> deleteToken() async => token = null;

  @override
  Future<void> saveUserData(String data) async {}

  @override
  Future<void> deleteUserData() async {}
}

void main() {
  late _ThrowingRemote remote;
  late _MemoryLocal local;
  late AuthRepositoryImpl repository;

  setUp(() {
    remote = _ThrowingRemote();
    local = _MemoryLocal();
    repository = AuthRepositoryImpl(remote, local);
  });

  test('login converts unexpected errors to unknown failures', () async {
    remote.error = StateError('boom');

    final result = await repository.login('a@b.com', 'ValidP@ss1');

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

  test('register converts unexpected errors to unknown failures', () async {
    remote.error = ArgumentError('bad argument');

    final result = await repository.register('a@b.com', 'ValidP@ss1', 'Ada');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Unexpected error during registration',
      ),
    );
  });

  test('unexpected errors never propagate out of login', () async {
    remote.error = Exception('socket implementation bug');

    final result = await repository.login('a@b.com', 'ValidP@ss1');

    expect(result.isLeft(), isTrue);
  });
}
