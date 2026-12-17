import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  group('Validators.passwordMissingRequirements', () {
    test('lists every unmet rule for an empty value', () {
      final missing = Validators.passwordMissingRequirements('');
      expect(missing, contains('8+ characters'));
      expect(missing, contains('a letter'));
      expect(missing, contains('a number'));
      expect(missing, contains('a special character'));
    });

    test('returns an empty list once every rule is satisfied', () {
      expect(Validators.passwordMissingRequirements('Abcdef12!'), isEmpty);
    });

    test('flags leading or trailing spaces', () {
      expect(
        Validators.passwordMissingRequirements('Abcdef12! '),
        equals(['no leading or trailing spaces']),
      );
      expect(Validators.password('Abcdef12! '), isNotNull);
    });

    test('reports only the missing rules', () {
      expect(
        Validators.passwordMissingRequirements('abcdefgh'),
        equals(['a number', 'a special character']),
      );
      expect(
        Validators.passwordMissingRequirements('abcdefg1'),
        equals(['a special character']),
      );
    });
  });

  group('Validators.salaryRange', () {
    test('accepts blank and well-formed ranges', () {
      expect(Validators.salaryRange(null), isNull);
      expect(Validators.salaryRange('  '), isNull);
      expect(Validators.salaryRange(r'$80k – $120k'), isNull);
      expect(Validators.salaryRange('120,000-150,000'), isNull);
    });

    test('rejects inverted ranges', () {
      expect(
        Validators.salaryRange(r'$150k – $90k'),
        'Minimum salary should not exceed the maximum',
      );
    });

    test('rejects over-long strings', () {
      expect(Validators.salaryRange('9' * 101), 'Salary range is too long');
    });
  });

  group('Validators.identifier', () {
    test('requires a value and rejects spaces', () {
      expect(Validators.identifier(''), 'ID is required');
      expect(Validators.identifier('abc def'), 'ID must not contain spaces');
      expect(Validators.identifier('abc-123'), isNull);
    });

    test('enforces the maximum length', () {
      expect(Validators.identifier('a' * 65), contains('must not exceed'));
    });
  });

  group('Validators.multilineText', () {
    test('treats blank values as valid and enforces limits', () {
      expect(Validators.multilineText('  '), isNull);
      expect(Validators.multilineText('a' * 11, maxLength: 10), isNotNull);
    });

    test('rejects control characters', () {
      expect(Validators.multilineText('bad\u0007bell'), isNotNull);
      expect(Validators.multilineText('line one\nline two'), isNull);
    });
  });
}
