import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';
import 'package:jobpilot_ai/domain/usecases/auth/login_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/logout_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/register_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/register/register_screen.dart';

/// Minimal repository: the screen only needs an [AuthBloc] to build; these
/// tests exercise rendering and the live password-strength meter, which never
/// dispatch to the bloc, so no async resolution is required.
class FakeAuthRepository implements AuthRepository {
  @override
  Future<Either<Failure, User>> login(String email, String password) async =>
      const Right(User.empty);

  @override
  Future<Either<Failure, User>> register(
    String email,
    String password,
    String name,
  ) async =>
      const Right(User.empty);

  @override
  Future<Either<Failure, User>> getMe() async => const Right(User.empty);

  @override
  Future<Either<Failure, void>> logout() async => const Right(null);

  @override
  Future<bool> isAuthenticated() async => false;
}

void main() {
  late AuthBloc bloc;

  setUp(() {
    bloc = AuthBloc(
      LoginUseCase(FakeAuthRepository()),
      RegisterUseCase(FakeAuthRepository()),
      LogoutUseCase(FakeAuthRepository()),
    );
  });

  tearDown(() => bloc.close());

  Future<void> pumpRegister(WidgetTester tester) async {
    final router = GoRouter(
      initialLocation: '/register',
      routes: [
        GoRoute(
          path: '/register',
          builder: (_, _) => BlocProvider<AuthBloc>.value(
            value: bloc,
            child: const RegisterScreen(),
          ),
        ),
        GoRoute(
          path: '/dashboard',
          builder: (_, _) => const Scaffold(body: Text('Dashboard home')),
        ),
      ],
    );
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
  }

  testWidgets('renders the registration form', (tester) async {
    await pumpRegister(tester);

    expect(find.text('Create Account'), findsOneWidget);
    // Name, email, password, and confirm-password fields.
    expect(find.byType(TextFormField), findsNWidgets(4));
    expect(find.text('Already have an account? Sign In'), findsOneWidget);
    // The strength meter is hidden until a password is typed.
    expect(find.text('Password Strength'), findsNothing);
  });

  testWidgets('shows the live password strength meter while typing',
      (tester) async {
    await pumpRegister(tester);

    // 12+ chars with a letter, digit, and special character scores the top
    // tier, so the meter must read "Strong".
    await tester.enterText(find.byType(TextFormField).at(2), 'Str0ng!Pass1');
    await tester.pump();

    expect(find.text('Password Strength'), findsOneWidget);
    expect(find.text('Strong'), findsOneWidget);
  });
}
