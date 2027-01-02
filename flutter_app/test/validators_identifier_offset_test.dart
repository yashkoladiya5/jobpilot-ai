import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  group('Validators.identifier backend alignment', () {
    test('accepts UUID-style and alphanumeric identifiers', () {
      expect(
        Validators.identifier('550e8400-e29b-41d4-a716-446655440000'),
        isNull,
      );
      expect(Validators.identifier('job_ABC-123'), isNull);
      expect(Validators.identifier('  job_ABC-123  '), isNull);
    });

    test('rejects path and query characters', () {
      for (final value in [
        'job/123',
        'job\\123',
        'job?x=1',
        'job#section',
        'job%20id',
        'job.123',
        '..',
      ]) {
        expect(
          Validators.identifier(value),
          'ID may only contain letters, numbers, hyphens, or underscores',
          reason: value,
        );
      }
    });

    test('checks max length in code points before charset', () {
      expect(
        Validators.identifier('a' * 65),
        'ID must not exceed 64 characters',
      );
      expect(Validators.identifier('a' * 64), isNull);
    });
  });

  group('Validators.date offset boundaries', () {
    test('accepts offsets at the valid boundary', () {
      expect(Validators.date('2025-06-01T12:00+23:59'), isNull);
      expect(Validators.date('2025-06-01T12:00-00:00'), isNull);
    });

    test('rejects impossible minutes and hours in offsets', () {
      expect(Validators.date('2025-06-01T12:00+00:60'), contains('valid date'));
      expect(Validators.date('2025-06-01T12:00-24:00'), contains('valid date'));
    });

    test('dateRange compares offsets correctly', () {
      expect(
        Validators.dateRange(
          '2025-06-01T10:00:00+05:30',
          '2025-06-01T05:00:00Z',
        ),
        isNull,
      );
      expect(
        Validators.dateRange(
          '2025-06-01T10:00:00Z',
          '2025-06-01T09:00:00Z',
        ),
        contains('on or after'),
      );
    });
  });
}
