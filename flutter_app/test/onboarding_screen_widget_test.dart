import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/presentation/pages/onboarding/onboarding_screen.dart';

void main() {
  setUp(() {
    // The plugin's built-in test mock backs the onboarding-completed write,
    // the same pattern auth_repository_test uses.
    FlutterSecureStorage.setMockInitialValues({});
  });

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 1200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final router = GoRouter(
      initialLocation: '/onboarding',
      routes: [
        GoRoute(
          path: '/onboarding',
          builder: (context, state) => const OnboardingScreen(),
        ),
        GoRoute(
          path: '/login',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Login placeholder')),
          ),
        ),
        GoRoute(
          path: '/register',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Register placeholder')),
          ),
        ),
      ],
    );

    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.pumpAndSettle();
  }

  Future<void> reachLastPage(WidgetTester tester) async {
    // Tap Continue until the last page replaces it with the closing CTA,
    // however many pages deep the test already is.
    while (find.text('Continue').evaluate().isNotEmpty) {
      await tester.tap(find.text('Continue'));
      await tester.pumpAndSettle();
    }
  }

  testWidgets('renders the first page with skip and continue',
      (tester) async {
    await pumpScreen(tester);

    expect(find.text('Track Every Application'), findsOne);
    expect(find.text('Skip'), findsOne);
    expect(find.text('Continue'), findsOne);
    expect(find.text('Swipe to explore'), findsOne);
  });

  testWidgets('continues through the pages to the closing call to action',
      (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(find.text('AI That Helps You Get Hired'), findsOne);

    await reachLastPage(tester);

    expect(find.text('Ready to Land Your Dream Job?'), findsOne);
    expect(find.text('Get Started'), findsOne);
    expect(find.text('Create Account'), findsOne);
    expect(find.text('I already have an account'), findsOne);
    // Skip and Continue disappear on the last page.
    expect(find.text('Skip'), findsNothing);
    expect(find.text('Continue'), findsNothing);
  });

  testWidgets('skip completes onboarding and routes to login',
      (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.text('Skip'));
    await tester.pumpAndSettle();

    expect(find.text('Login placeholder'), findsOne);
    expect(find.text('Onboarding placeholder'), findsNothing);
  });

  testWidgets('Get Started routes to register', (tester) async {
    await pumpScreen(tester);
    await reachLastPage(tester);

    await tester.tap(find.text('Get Started'));
    await tester.pumpAndSettle();

    expect(find.text('Register placeholder'), findsOne);
  });

  testWidgets('the last page routes returning users to login',
      (tester) async {
    await pumpScreen(tester);
    await reachLastPage(tester);

    await tester.tap(find.text('I already have an account'));
    await tester.pumpAndSettle();

    expect(find.text('Login placeholder'), findsOne);
  });
}