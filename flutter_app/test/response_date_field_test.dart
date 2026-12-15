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
}
