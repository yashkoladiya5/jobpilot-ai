import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';
import 'package:jobpilot_ai/domain/usecases/auth/login_usecase.dart';

class _RecordingRepo implements AuthRepository {
  int loginCalls = 0;
  String? email;
  String? password;

  @override
  Future<Either<Failure, User>> login(String email, String password) async {
    loginCalls++;
    this.email = email;
    this.password = password;
    return Right(User(id: 'u1', email: email, name: 'User'));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _RecordingRepo repository;
  late LoginUseCase useCase;

  setUp(() {
    repository = _RecordingRepo();
    useCase = LoginUseCase(repository);
  });

  group('LoginUseCase backend alignment', () {
    test('rejects malformed and control-character emails before the repo',
        () async {
      for (final email in [
        'not-an-email',
        'user@test',
        'user@test.com\u0000',
        'user\n@test.com',
        '${'a' * 250}@test.com',
      ]) {
        final result = await useCase(email, 'Secret123!');
        expect(result, isA<Left<Failure, User>>(), reason: email);
      }
      expect(repository.loginCalls, 0);
    });

    test('rejects oversized and control-character passwords', () async {
      expect(
        await useCase('user@test.com', 'A' * 129),
        isA<Left<Failure, User>>(),
      );
      for (final password in [
        'Secret\u0000Pass1!',
        'Secret\nPass1!',
        'Secret\u007fPass1!',
      ]) {
        expect(
          await useCase('user@test.com', password),
          isA<Left<Failure, User>>(),
          reason: password,
        );
      }
      expect(repository.loginCalls, 0);
    });

    test('normalizes valid credentials before calling the repository',
        () async {
      final result = await useCase('  User@Example.COM ', 'Secret123!');
      expect(result.isRight(), isTrue);
      expect(repository.email, 'user@example.com');
      expect(repository.password, 'Secret123!');
      expect(repository.loginCalls, 1);
    });

    test('accepts a 128-character password boundary', () async {
      final password = 'A1!${'x' * 125}';
      final result = await useCase('user@test.com', password);
      expect(result.isRight(), isTrue);
      expect(repository.password, password);
    });
  });
}
