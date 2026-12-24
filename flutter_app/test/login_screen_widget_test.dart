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
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';
import 'package:jobpilot_ai/presentation/pages/login/login_screen.dart';

/// Records login calls so the test can assert what the screen dispatched.
class FakeAuthRepository implements AuthRepository {
  final List<(String, String)> loginCalls = [];
  Either<Failure, User> loginResult =
      const Right(User(id: 'u1', email: 'alex@example.com', name: 'Alex Doe'));

  @override
  Future<Either<Failure, User>> login(String email, String password) async {
    loginCalls.add((email, password));
    return loginResult;
  }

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
  late FakeAuthRepository repository;
  late AuthBloc bloc;

  setUp(() {
    repository = FakeAuthRepository();
    bloc = AuthBloc(
      LoginUseCase(repository),
      RegisterUseCase(repository),
      LogoutUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  /// Boots the login screen as the initial route so `context.go` navigation
  /// lands on real destinations instead of throwing.
  Future<void> pumpLogin(WidgetTester tester) async {
    final router = GoRouter(
      initialLocation: '/login',
      routes: [
        GoRoute(
          path: '/login',
          builder: (_, __) => BlocProvider<AuthBloc>.value(
            value: bloc,
            child: const LoginScreen(),
          ),
        ),
        GoRoute(
          path: '/dashboard',
          builder: (_, __) => const Scaffold(body: Text('Dashboard home')),
        ),
        GoRoute(
          path: '/register',
          builder: (_, __) => const Scaffold(body: Text('Register home')),
        ),
      ],
    );
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
  }

  Future<void> fillForm(WidgetTester tester) async {
    final fields = find.byType(TextFormField);
    await tester.enterText(fields.first, '  alex@example.com  ');
    await tester.enterText(fields.last, 'secret123');
  }

  testWidgets('renders the sign-in form', (tester) async {
    await pumpLogin(tester);

    expect(find.text('Sign In'), findsOneWidget);
    expect(find.byType(TextFormField), findsNWidgets(2));
    expect(find.text("Don't have an account? Register"), findsOneWidget);
  });

  testWidgets('shows validation errors for empty fields without logging in',
      (tester) async {
    await pumpLogin(tester);

    await tester.tap(find.text('Sign In'));
    await tester.pump();

    expect(find.text('Email is required'), findsOneWidget);
    expect(find.text('Password is required'), findsOneWidget);
    expect(repository.loginCalls, isEmpty);
  });

  testWidgets('dispatches login with the trimmed email on valid submit',
      (tester) async {
    await pumpLogin(tester);
    await fillForm(tester);

    await tester.tap(find.text('Sign In'));
    await tester.pump();
    await tester.pumpAndSettle();

    // The bloc trims and lowercases before calling the repository.
    expect(repository.loginCalls.single.$1, 'alex@example.com');
    expect(repository.loginCalls.single.$2, 'secret123');
  });

  testWidgets('navigates to the dashboard after successful authentication',
      (tester) async {
    await pumpLogin(tester);
    await fillForm(tester);

    await tester.tap(find.text('Sign In'));
    // The loading spinner animates forever, so pumpAndSettle would never
    // settle while AuthLoading is on screen. runAsync lets the bloc's async
    // login resolve on the real event loop, then we settle the route change.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump();
    await tester.pumpAndSettle();

    expect(bloc.state, isA<Authenticated>());
    expect(find.text('Dashboard home'), findsOneWidget);
  });

  testWidgets('shows an error snackbar and re-enables the button on failure',
      (tester) async {
    repository.loginResult =
        const Left(Failure.networkFailure(message: 'You are offline'));
    await pumpLogin(tester);
    await fillForm(tester);

    await tester.tap(find.text('Sign In'));
    // Let the async login resolve on the real event loop (see the note in the
    // navigation test), then settle the snackbar entrance animation.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump();
    await tester.pumpAndSettle();

    expect(bloc.state, isA<AuthError>());
    expect(find.text('You are offline'), findsOneWidget);
    // The submit guard must reset so the user can retry.
    expect(
      tester.widget<ElevatedButton>(find.byType(ElevatedButton).first).enabled,
      isTrue,
    );
  });

  testWidgets('navigates to the register screen from the footer link',
      (tester) async {
    await pumpLogin(tester);

    await tester.tap(find.text("Don't have an account? Register"));
    await tester.pumpAndSettle();

    expect(find.text('Register home'), findsOneWidget);
  });
}
