import 'dart:collection';

import 'package:dartz/dartz.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/local/auth_local_datasource.dart';
import 'package:jobpilot_ai/data/datasources/remote/auth_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/auth_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';

class _ExplodingUserMap extends MapBase<String, dynamic> {
  @override
  dynamic operator [](Object? key) => null;

  @override
  void operator []=(String key, dynamic value) {}

  @override
  void clear() {}

  @override
  Iterable<MapEntry<String, dynamic>> get entries =>
      throw StateError('unexpected map failure');

  @override
  Iterable<String> get keys => throw StateError('unexpected map failure');

  @override
  dynamic remove(Object? key) => null;
}

class _MapRemote extends AuthRemoteDataSource {
  _MapRemote(this.response) : super(DioClient());

  final Map<String, dynamic> response;

  @override
  Future<Map<String, dynamic>> login(String email, String password) async =>
      response;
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
  test('persistSession maps unexpected parse exceptions to unknown failure',
      () async {
    final remote = _MapRemote({
      'success': true,
      'message': 'ok',
      'data': {
        'user': _ExplodingUserMap(),
        'token': 'tok-1',
      },
    });
    final repository = AuthRepositoryImpl(remote, _MemoryLocal());

    final result = await repository.login('a@b.com', 'ValidP@ss1');

    expect(
      result,
      isA<Left<Failure, User>>().having(
        (left) => left.value.userMessage,
        'message',
        'Unexpected error while processing authentication response',
      ),
    );
  });
}
