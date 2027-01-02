import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  group('email hardening', () {
    test('rejects consecutive dots and over-long addresses', () {
      expect(Validators.email('a..b@example.com'), isNotNull);
      expect(
        Validators.email('${'a' * 250}@example.com'),
        'Email address is too long',
      );
    });

    test('rejects domains without a dot', () {
      expect(Validators.email('person@localhost'), isNotNull);
    });

    test('still accepts normal addresses', () {
      expect(Validators.email('  Person@Example.COM '), isNull);
    });
  });

  group('password length limits', () {
    test('rejects passwords longer than 128 characters', () {
      final long = '${'aA1!' * 40}b';
      expect(Validators.password(long), 'Password must not exceed 128 characters');
    });
  });

  group('url hardening', () {
    test('rejects embedded credentials', () {
      expect(Validators.url('https://user:pass@example.com'), isNotNull);
    });

    test('rejects hosts without a domain', () {
      expect(Validators.url('https://localhost:3000'), isNotNull);
    });

    test('accepts a normal https url', () {
      expect(Validators.url('https://jobs.example.com/role/42'), isNull);
    });
  });

  group('identifier hardening', () {
    test('rejects control characters and spaces', () {
      expect(Validators.identifier('abc\u0001def'), isNotNull);
      expect(Validators.identifier('abc def'), isNotNull);
      expect(Validators.identifier('job-123'), isNull);
    });

    test('rejects URL-unsafe characters the backend id schema disallows', () {
      expect(Validators.identifier('job/123'), isNotNull);
      expect(Validators.identifier('../etc'), isNotNull);
      expect(Validators.identifier('job.123'), isNotNull);
      expect(Validators.identifier('job#frag'), isNotNull);
      expect(Validators.identifier('job_123-A'), isNull);
    });
  });

  group('bounded helpers', () {
    test('negative limits are treated as no-op', () {
      expect(Validators.maxLength('abc', -1), isNull);
      expect(Validators.minLength('abc', -5), isNull);
    });

    test('counts characters by Unicode code point', () {
      expect(Validators.maxLength('😀😀', 2), isNull);
      expect(Validators.maxLength('😀😀', 1), isNotNull);
      expect(Validators.minLength('😀😀', 2), isNull);
      expect(Validators.multilineText('😀' * 4, maxLength: 4), isNull);
      // Identifiers are ASCII-only, so an emoji id is rejected regardless of
      // its code-point length.
      expect(Validators.identifier('😀' * 4, maxLength: 4), isNotNull);
      expect(Validators.identifier('a' * 4, maxLength: 4), isNull);
    });
  });
}
