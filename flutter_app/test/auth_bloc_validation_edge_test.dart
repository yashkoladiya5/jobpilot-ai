import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';
import 'package:jobpilot_ai/domain/usecases/auth/login_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/logout_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/register_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_event.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';

class _FakeAuthRepository implements AuthRepository {
  bool authenticated = false;
  bool throwOnAuthenticated = false;
  Either<Failure, User>? meResult;
  int loginCalls = 0;
  int registerCalls = 0;
  String? lastLoginEmail;
  String? lastRegisterName;

  @override
  Future<Either<Failure, User>> login(String email, String password) async {
    loginCalls++;
    lastLoginEmail = email;
    return Right(User(id: 'u1', email: email, name: 'Alex'));
  }

  @override
  Future<Either<Failure, User>> register(
    String email,
    String password,
    String name,
  ) async {
    registerCalls++;
    lastRegisterName = name;
    return Right(User(id: 'u1', email: email, name: name));
  }

  @override
  Future<Either<Failure, Unit>> logout() async => const Right(unit);

  @override
  Future<bool> isAuthenticated() async {
    if (throwOnAuthenticated) throw StateError('storage down');
    return authenticated;
  }

  @override
  Future<Either<Failure, User>> getMe() async =>
      meResult ??
      const Right(User(id: 'u1', email: 'alex@example.com', name: 'Alex'));
}

void main() {
  late _FakeAuthRepository repository;
  late AuthBloc bloc;

  setUp(() {
    repository = _FakeAuthRepository();
    bloc = AuthBloc(
      LoginUseCase(repository),
      RegisterUseCase(repository),
      LogoutUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  group('LoginSubmitted validation', () {
    blocTest<AuthBloc, AuthState>(
      'rejects missing credentials before calling the repository',
      build: () => bloc,
      act: (bloc) {
        bloc.add(const LoginSubmitted(email: '  ', password: 'pw'));
        bloc.add(const LoginSubmitted(email: 'a@b.co', password: ''));
      },
      expect: () => [
        const AuthError(message: 'Email and password are required'),
      ],
      verify: (_) {
        expect(repository.loginCalls, 0);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'rejects over-long email and malformed email',
      build: () => bloc,
      act: (bloc) {
        bloc.add(LoginSubmitted(
          email: '${'a' * 250}@example.com',
          password: 'pw',
        ));
        bloc.add(const LoginSubmitted(email: 'not-an-email', password: 'pw'));
      },
      expect: () => [
        const AuthError(message: 'Email or password is too long'),
        const AuthError(message: 'Please enter a valid email address'),
      ],
      verify: (_) {
        expect(repository.loginCalls, 0);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'treats a malformed email as invalid',
      build: () => bloc,
      act: (bloc) =>
          bloc.add(const LoginSubmitted(email: 'not-an-email', password: 'pw')),
      expect: () => [
        const AuthError(message: 'Please enter a valid email address'),
      ],
      verify: (_) {
        expect(repository.loginCalls, 0);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'rejects control characters rejected by the login usecase',
      build: () => bloc,
      act: (bloc) => bloc.add(const LoginSubmitted(
        email: 'user\u0001@example.com',
        password: 'Secret123!',
      )),
      expect: () => [
        isA<AuthLoading>(),
        const AuthError(message: 'Please provide a valid email address'),
      ],
      verify: (_) {
        expect(repository.loginCalls, 0);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'normalizes the email before logging in',
      build: () => bloc,
      act: (bloc) => bloc.add(const LoginSubmitted(
        email: '  Alex@Example.COM ',
        password: 'Secret123!',
      )),
      expect: () => [
        const AuthLoading(),
        isA<Authenticated>(),
      ],
      verify: (_) {
        expect(repository.lastLoginEmail, 'alex@example.com');
        expect(repository.loginCalls, 1);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'ignores duplicate login while a request is in flight',
      seed: () => const AuthLoading(),
      build: () => bloc,
      act: (bloc) =>
          bloc.add(const LoginSubmitted(email: 'a@b.co', password: 'pw')),
      expect: () => <AuthState>[],
      verify: (_) {
        expect(repository.loginCalls, 0);
      },
    );
  });

  group('RegisterSubmitted validation', () {
    blocTest<AuthBloc, AuthState>(
      'rejects missing fields and single-character names',
      build: () => bloc,
      act: (bloc) {
        bloc.add(const RegisterSubmitted(
          email: '',
          password: 'ValidP@ss1',
          name: 'Alex',
        ));
        bloc.add(const RegisterSubmitted(
          email: 'alex@example.com',
          password: 'ValidP@ss1',
          name: ' A ',
        ));
      },
      expect: () => [
        const AuthError(message: 'All fields are required to register'),
        const AuthError(message: 'Name must be at least 2 characters'),
      ],
      verify: (_) {
        expect(repository.registerCalls, 0);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'rejects names longer than 80 code points',
      build: () => bloc,
      act: (bloc) => bloc.add(RegisterSubmitted(
        email: 'alex@example.com',
        password: 'ValidP@ss1',
        name: 'a' * 81,
      )),
      expect: () => [
        const AuthError(message: 'One or more fields are too long'),
      ],
      verify: (_) {
        expect(repository.registerCalls, 0);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'accepts a 60-emoji name even though it exceeds 100 UTF-16 code units',
      build: () => bloc,
      act: (bloc) => bloc.add(RegisterSubmitted(
        email: 'alex@example.com',
        password: 'ValidP@ss1',
        name: '😀' * 60,
      )),
      expect: () => [
        const AuthLoading(),
        isA<Authenticated>(),
      ],
      verify: (_) {
        expect(repository.registerCalls, 1);
        expect(repository.lastRegisterName, '😀' * 60);
      },
    );

    blocTest<AuthBloc, AuthState>(
      'rejects an invalid registration email before calling the usecase',
      build: () => bloc,
      act: (bloc) => bloc.add(const RegisterSubmitted(
        email: 'invalid',
        password: 'ValidP@ss1',
        name: 'Alex',
      )),
      expect: () => [
        const AuthError(message: 'Please enter a valid email address'),
      ],
      verify: (_) {
        expect(repository.registerCalls, 0);
      },
    );
  });

  group('CheckAuthStatus edge paths', () {
    blocTest<AuthBloc, AuthState>(
      'maps a failed profile refresh to Unauthenticated',
      setUp: () {
        repository.authenticated = true;
        repository.meResult =
            const Left(Failure.serverFailure(message: 'Account disabled'));
      },
      build: () => bloc,
      act: (bloc) => bloc.add(const CheckAuthStatus()),
      expect: () => [
        const AuthLoading(),
        const Unauthenticated(),
      ],
    );

    blocTest<AuthBloc, AuthState>(
      'maps a storage exception to Unauthenticated',
      setUp: () {
        repository.throwOnAuthenticated = true;
      },
      build: () => bloc,
      act: (bloc) => bloc.add(const CheckAuthStatus()),
      expect: () => [
        const AuthLoading(),
        const Unauthenticated(),
      ],
    );
  });

  test('state helpers expose auth status and busy flags', () {
    expect(bloc.isAuthenticated, isFalse);
    expect(bloc.isBusy, isFalse);
  });
}
