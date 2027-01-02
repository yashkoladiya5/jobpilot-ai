import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  group('Validators.confirmPassword', () {
    test('requires a confirmation value', () {
      expect(
        Validators.confirmPassword(null, 'secret123'),
        'Password confirmation is required',
      );
      expect(
        Validators.confirmPassword('   ', 'secret123'),
        'Password confirmation is required',
      );
    });

    test('rejects a mismatch and accepts an exact match', () {
      expect(
        Validators.confirmPassword('secret124', 'secret123'),
        'Passwords do not match',
      );
      expect(Validators.confirmPassword('secret123', 'secret123'), isNull);
    });
  });

  group('Validators.integer', () {
    test('treats blank input as optional and passes valid integers', () {
      expect(Validators.integer(null), isNull);
      expect(Validators.integer('   '), isNull);
      expect(Validators.integer('42'), isNull);
      expect(Validators.integer(' -7 '), isNull);
    });

    test('rejects non-integers and out-of-range bigints', () {
      expect(
        Validators.integer('12.5'),
        'Value must be a whole number',
      );
      expect(
        Validators.integer('99999999999999999999'),
        'Value is out of range',
      );
      expect(
        Validators.integer('abc', fieldName: 'Count'),
        'Count must be a whole number',
      );
    });

    test('enforces min and max bounds with the field name in the message', () {
      expect(
        Validators.integer('3', min: 5, fieldName: 'Rounds'),
        'Rounds must be at least 5',
      );
      expect(
        Validators.integer('10', max: 5, fieldName: 'Rounds'),
        'Rounds must not exceed 5',
      );
      expect(Validators.integer('5', min: 5, max: 5), isNull);
    });
  });

  group('Validators.compose', () {
    test('returns null for an empty validator list', () {
      expect(Validators.compose(const []), isNull);
    });

    test('returns the first error and short-circuits the rest', () {
      var laterRuns = false;
      final error = Validators.compose([
        () => 'first problem',
        () {
          laterRuns = true;
          return 'second problem';
        },
      ]);
      expect(error, 'first problem');
      expect(laterRuns, isFalse);
    });

    test('returns null when every validator passes', () {
      expect(
        Validators.compose([() => null, () => null, () => null]),
        isNull,
      );
    });
  });

  group('Validators.singleLineText', () {
    test('blank input is optional unless required', () {
      expect(Validators.singleLineText(null), isNull);
      expect(Validators.singleLineText('  '), isNull);
      expect(
        Validators.singleLineText('', required: true, fieldName: 'Company'),
        'Company is required',
      );
    });

    test('rejects control characters and over-long input', () {
      expect(
        Validators.singleLineText('bad\u0000text'),
        'Text contains unsupported characters',
      );
      expect(
        Validators.singleLineText('a' * 121),
        'Text must not exceed 120 characters',
      );
      expect(
        Validators.singleLineText('a' * 121, maxLength: 10, fieldName: 'Note'),
        'Note must not exceed 10 characters',
      );
    });

    test('counts grapheme runes so emoji stay within bounds', () {
      expect(Validators.singleLineText('\u{1F600}' * 120), isNull);
      expect(
        Validators.singleLineText('\u{1F600}' * 121),
        'Text must not exceed 120 characters',
      );
    });

    test('multilineText treats negative maxLength as unbounded', () {
      expect(Validators.multilineText('hello', maxLength: -1), isNull);
      expect(Validators.multilineText('hello', maxLength: 0), isNotNull);
    });
  });
}