import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

void main() {
  test('asDateField parses ISO strings and rejects malformed values', () {
    final json = {
      'createdAt': '2026-02-03T10:00:00Z',
      'bad': 'not-a-date',
      'missing': null,
    };
    expect(asDateField(json, 'createdAt'), DateTime.utc(2026, 2, 3, 10));
    expect(asDateField(json, 'bad'), isNull);
    expect(asDateField(json, 'missing'), isNull);
  });

  test('asDateField rejects rolled-over and non-ISO dates', () {
    for (final bad in ['2025-02-30', '2025-13-01', '2025-01-01T25:00:00', '1']) {
      expect(asDateField({'at': bad}, 'at'), isNull, reason: bad);
    }
    final leap = asDateField({'at': '2024-02-29'}, 'at');
    expect(leap, isNotNull);
    expect([leap!.year, leap.month, leap.day], [2024, 2, 29]);
  });
}
