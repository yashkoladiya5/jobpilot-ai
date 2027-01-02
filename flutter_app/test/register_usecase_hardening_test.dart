import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';
import 'package:jobpilot_ai/domain/usecases/auth/register_usecase.dart';

class _RecordingRepo implements AuthRepository {
  int registerCalls = 0;
  String? email;
  String? password;
  String? name;

  @override
  Future<Either<Failure, User>> register(
      String email, String password, String name) async {
    registerCalls++;
    this.email = email;
    this.password = password;
    this.name = name;
    return Right(User(id: 'u1', email: email, name: name));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _RecordingRepo repository;
  late RegisterUseCase useCase;

  setUp(() {
    repository = _RecordingRepo();
    useCase = RegisterUseCase(repository);
  });

  group('RegisterUseCase backend alignment', () {
    test('rejects control characters in email, password and name', () async {
      for (final result in [
        await useCase('a\u0001b@test.com', 'ValidP@ss123', 'Alex'),
        await useCase('user@test.com', 'ValidP\u0001ss123', 'Alex'),
        await useCase('user@test.com', 'ValidP@ss123', 'Al\u0000ex'),
        await useCase('user@test.com', 'ValidP@ss123', 'Al\u009bex'),
      ]) {
        expect(result.isLeft(), isTrue);
      }
      expect(repository.registerCalls, 0);
    });

    test('rejects password with leading or trailing spaces', () async {
      for (final password in [
        ' ValidP@ss123',
        'ValidP@ss123 ',
        ' ValidP@ss123 ',
      ]) {
        final result = await useCase('user@test.com', password, 'Alex');
        expect(result.isLeft(), isTrue, reason: password);
      }
      expect(repository.registerCalls, 0);
    });

    test('requires special characters from the backend set', () async {
      // Accented/non-ASCII symbols and control characters are not in the
      // backend special-character class.
      for (final password in ['Password1é', 'Password1\u0001', 'Password1£']) {
        final result = await useCase('user@test.com', password, 'Alex');
        expect(result.isLeft(), isTrue, reason: password);
      }
      expect(repository.registerCalls, 0);

      final ok = await useCase('user@test.com', 'Password1!', 'Alex');
      expect(ok.isRight(), isTrue);
      expect(repository.registerCalls, 1);
    });

    test('trims and lowercases valid registration fields', () async {
      final result =
          await useCase('  NewUser@Example.COM ', 'ValidP@ss123', '  Jordan ');
      expect(result.isRight(), isTrue);
      expect(repository.email, 'newuser@example.com');
      expect(repository.name, 'Jordan');
      expect(repository.password, 'ValidP@ss123');
    });
  });
}
