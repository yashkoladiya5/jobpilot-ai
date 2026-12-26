import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';
import 'package:jobpilot_ai/domain/usecases/auth/login_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/logout_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/register_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/splash/splash_screen.dart';

const tUser = User(id: 'u1', email: 'user@example.com', name: 'Test User');

/// Minimal AuthRepository: only the session check matters for the splash.
class FakeAuthRepository implements AuthRepository {
  bool? authenticated;
  Either<Failure, User>? meResponse;

  // When set, the session check hangs on this future, exercising the
  // splash's escape timeout.
  Future<bool>? pendingAuth;

  @override
  Future<bool> isAuthenticated() =>
      pendingAuth ?? Future.value(authenticated ?? false);

  @override
  Future<Either<Failure, User>> getMe() =>
      Future.value(meResponse ?? const Right(tUser));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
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

  // The plugin's built-in test mock backs the onboarding-completed flag,
  // the same pattern auth_repository_test uses.
  void mockOnboardingDone(bool done) {
    FlutterSecureStorage.setMockInitialValues(
      done ? const {'onboarding_done': 'true'} : const {},
    );
  }

  Future<GoRouter> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 1200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final router = GoRouter(
      initialLocation: '/splash',
      routes: [
        GoRoute(
          path: '/splash',
          builder: (context, state) => const SplashScreen(),
        ),
        GoRoute(
          path: '/dashboard',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Dashboard placeholder')),
          ),
        ),
        GoRoute(
          path: '/onboarding',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Onboarding placeholder')),
          ),
        ),
        GoRoute(
          path: '/login',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Login placeholder')),
          ),
        ),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<AuthBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    return router;
  }

  // The splash loops the shimmer and spinner forever, so pumpAndSettle is
  // unusable; drive the flow with fixed pumps instead. The bloc created in
  // setUp delivers on the real event loop, hence the runAsync drains.
  Future<void> settleNavigations(WidgetTester tester) async {
    for (var i = 0; i < 4; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      for (var p = 0; p < 4; p++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
  }

  testWidgets('shows the branded splash while the session is checked',
      (tester) async {
    // Keep the session check hanging so the splash stays put.
    repository.pendingAuth = Completer<bool>().future;
    mockOnboardingDone(false);

    await pumpScreen(tester);
    await tester.pump(const Duration(milliseconds: 100));

    expect(find.text('JobPilot AI'), findsOne);
    expect(find.text('Track. Analyze. Land the offer.'), findsOne);
    expect(find.text('Securing your session…'), findsOne);
    expect(find.byType(CircularProgressIndicator), findsWidgets);
  });

  testWidgets('routes a signed-in user to the dashboard', (tester) async {
    repository.authenticated = true;
    repository.meResponse = const Right(tUser);
    mockOnboardingDone(false);

    await pumpScreen(tester);
    await settleNavigations(tester);

    expect(find.text('Dashboard placeholder'), findsOne);
    expect(find.text('Securing your session…'), findsNothing);
  });

  testWidgets('routes a signed-out user to onboarding when pending',
      (tester) async {
    repository.authenticated = false;
    mockOnboardingDone(false);

    await pumpScreen(tester);
    await settleNavigations(tester);

    expect(find.text('Onboarding placeholder'), findsOne);
  });

  testWidgets('routes a signed-out user to login after onboarding',
      (tester) async {
    repository.authenticated = false;
    mockOnboardingDone(true);

    await pumpScreen(tester);
    await settleNavigations(tester);

    expect(find.text('Login placeholder'), findsOne);
  });

  testWidgets('escapes a hanging session check via the timeout',
      (tester) async {
    // The session check never resolves; the splash's 10-second guard must
    // route onward instead of trapping the user.
    repository.pendingAuth = Completer<bool>().future;
    mockOnboardingDone(false);

    await pumpScreen(tester);
    await tester.pump(const Duration(seconds: 11));
    await settleNavigations(tester);

    expect(find.text('Onboarding placeholder'), findsOne);
  });
}