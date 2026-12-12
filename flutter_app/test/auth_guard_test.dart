import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/router/auth_guard.dart';

void main() {
  group('AuthGuard.normalizePath', () {
    test('collapses duplicate and trailing slashes', () {
      expect(AuthGuard.normalizePath('/login//'), '/login');
      expect(AuthGuard.normalizePath('/login/'), '/login');
      expect(AuthGuard.normalizePath('//jobs///'), '/jobs');
    });

    test('preserves query and fragment text', () {
      expect(AuthGuard.normalizePath('/login/?x=1'), '/login');
      expect(AuthGuard.normalizePath('/jobs?path=/a//b'), '/jobs');
    });

    test('maps blank input to root', () {
      expect(AuthGuard.normalizePath(''), '/');
      expect(AuthGuard.normalizePath('   '), '/');
    });
  });

  group('AuthGuard.isPublicLocation', () {
    final guard = AuthGuard();

    test('treats auth and onboarding routes as public', () {
      expect(guard.isPublicLocation('/login'), true);
      expect(guard.isPublicLocation('/register'), true);
      expect(guard.isPublicLocation('/onboarding'), true);
      expect(guard.isPublicLocation('/splash'), true);
    });

    test('treats child routes of public areas as public', () {
      expect(guard.isPublicLocation('/login/reset'), true);
      expect(guard.isPublicLocation('/register/step-2'), true);
    });

    test('protects private areas and lookalike prefixes', () {
      expect(guard.isPublicLocation('/dashboard'), false);
      expect(guard.isPublicLocation('/jobs'), false);
      expect(guard.isPublicLocation('/loginhelp'), false);
    });
  });
}
