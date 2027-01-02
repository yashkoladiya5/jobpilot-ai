import 'package:dartz/dartz.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/local/auth_local_datasource.dart';
import 'package:jobpilot_ai/data/datasources/remote/auth_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/auth_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';

class _MeRemote extends AuthRemoteDataSource {
  _MeRemote() : super(DioClient());

  Object? error;

  @override
  Future<Map<String, dynamic>> getMe() async {
    if (error != null) throw error!;
    return const {
      'success': true,
      'message': 'ok',
      'data': {'id': 'u1', 'email': 'alex@example.com', 'name': 'Alex'},
    };
  }
}

class _MeLocal extends AuthLocalDataSource {
  _MeLocal() : super(const FlutterSecureStorage());

  bool failSave = false;
  String? saved;

  @override
  Future<void> saveUserData(String data) async {
    if (failSave) throw StateError('disk full');
    saved = data;
  }
}

void main() {
  late _MeRemote remote;
  late _MeLocal local;
  late AuthRepositoryImpl repository;

  setUp(() {
    remote = _MeRemote();
    local = _MeLocal();
    repository = AuthRepositoryImpl(remote, local);
  });

  test('getMe maps a cache write failure to cache failure', () async {
    local.failSave = true;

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

  test('getMe maps an unexpected remote error to unknown failure', () async {
    remote.error = StateError('unexpected');

    final result = await repository.getMe();

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Unexpected error while loading profile',
      ),
    );
  });

  test('getMe caches the user JSON on success', () async {
    final result = await repository.getMe();

    expect(result.isRight(), isTrue);
    expect(local.saved, contains('alex@example.com'));
  });
}
