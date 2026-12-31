import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/router/auth_guard.dart';
import 'package:mocktail/mocktail.dart';

class _MockSecureStorage extends Mock implements FlutterSecureStorage {}

void main() {
  late _MockSecureStorage storage;
  late AuthGuard guard;

  setUp(() {
    storage = _MockSecureStorage();
    guard = AuthGuard(storage: storage);
  });

  void stubToken(String? token) {
    when(() => storage.read(key: AppConstants.authTokenKey))
        .thenAnswer((_) async => token);
  }

  Future<GoRouter> pumpRouter(
    WidgetTester tester, {
    required String location,
  }) async {
    final router = GoRouter(
      initialLocation: location,
      redirect: guard.guard,
      routes: [
        GoRoute(
          path: AppConstants.splashRoute,
          builder: (context, state) =>
              const Scaffold(body: Text('splash page')),
        ),
        GoRoute(
          path: AppConstants.loginRoute,
          builder: (context, state) => Scaffold(
            body: Text(
              'login page:${state.uri.queryParameters[AppConstants.redirectFromKey]}',
            ),
          ),
        ),
        GoRoute(
          path: AppConstants.registerRoute,
          builder: (context, state) =>
              const Scaffold(body: Text('register page')),
        ),
        GoRoute(
          path: AppConstants.dashboardRoute,
          builder: (context, state) =>
              const Scaffold(body: Text('dashboard page')),
        ),
        GoRoute(
          path: AppConstants.jobsRoute,
          builder: (context, state) =>
              const Scaffold(body: Text('jobs page')),
        ),
      ],
    );

    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
    return router;
  }

  testWidgets('unauthenticated private route redirects to login with target',
      (tester) async {
    stubToken(null);

    await pumpRouter(tester, location: '/jobs?filter=open');

    expect(
      find.text('login page:/jobs?filter=open'),
      findsOneWidget,
    );
  });

  testWidgets('unauthenticated public routes pass through', (tester) async {
    stubToken(null);

    await pumpRouter(tester, location: AppConstants.loginRoute);

    expect(find.text('login page:null'), findsOneWidget);
  });

  testWidgets('authenticated users are sent from login to the dashboard',
      (tester) async {
    stubToken('  valid-token  ');

    await pumpRouter(tester, location: AppConstants.loginRoute);

    expect(find.text('dashboard page'), findsOneWidget);
  });

  testWidgets('authenticated users may stay on splash and private routes',
      (tester) async {
    stubToken('valid-token');

    await pumpRouter(tester, location: AppConstants.splashRoute);
    expect(find.text('splash page'), findsOneWidget);

    await pumpRouter(tester, location: AppConstants.jobsRoute);
    expect(find.text('jobs page'), findsOneWidget);
  });

  testWidgets('blank tokens and storage failures are treated as signed out',
      (tester) async {
    stubToken('   ');
    await pumpRouter(tester, location: AppConstants.jobsRoute);
    expect(find.text('login page:/jobs'), findsOneWidget);

    when(() => storage.read(key: AppConstants.authTokenKey))
        .thenThrow(StateError('storage unavailable'));
    await pumpRouter(tester, location: AppConstants.dashboardRoute);
    expect(find.text('login page:/dashboard'), findsOneWidget);
  });
}
