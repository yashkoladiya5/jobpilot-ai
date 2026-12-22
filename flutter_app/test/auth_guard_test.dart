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

  group('AuthGuard.safeRedirect', () {
    const fallback = '/dashboard';

    test('falls back when the target is missing or blank', () {
      expect(AuthGuard.safeRedirect(null, fallback: fallback), fallback);
      expect(AuthGuard.safeRedirect('', fallback: fallback), fallback);
      expect(AuthGuard.safeRedirect('   ', fallback: fallback), fallback);
    });

    test('rejects external and protocol-relative targets', () {
      expect(
        AuthGuard.safeRedirect('https://evil.example', fallback: fallback),
        fallback,
      );
      expect(
        AuthGuard.safeRedirect('//evil.example/path', fallback: fallback),
        fallback,
      );
      expect(
        AuthGuard.safeRedirect('javascript:alert(1)', fallback: fallback),
        fallback,
      );
    });

    test('rejects auth-loop targets so users cannot bounce back', () {
      for (final loop in ['/login', '/register', '/splash', '/onboarding']) {
        expect(
          AuthGuard.safeRedirect(loop, fallback: fallback),
          fallback,
          reason: '$loop must not be a redirect target',
        );
      }
    });

    test('rejects backslash and control-character smuggling', () {
      expect(
        AuthGuard.safeRedirect('/jobs\\edit', fallback: fallback),
        fallback,
      );
      expect(
        AuthGuard.safeRedirect('/jobs/\u0000edit', fallback: fallback),
        fallback,
      );
    });

    test('passes safe same-app paths through, query and fragment intact', () {
      expect(
        AuthGuard.safeRedirect('/jobs/123?tab=notes', fallback: fallback),
        '/jobs/123?tab=notes',
      );
      expect(
        AuthGuard.safeRedirect('/resumes#latest', fallback: fallback),
        '/resumes#latest',
      );
      expect(
        AuthGuard.safeRedirect('  /dashboard  ', fallback: fallback),
        '/dashboard',
      );
    });
  });
}
