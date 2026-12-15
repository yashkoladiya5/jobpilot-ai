import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';

void main() {
  test('requirePathId trims and rejects blank ids', () {
    expect(requirePathId('  abc  '), 'abc');
    expect(() => requirePathId('   '), throwsFormatException);
    expect(() => requirePathId(null), throwsFormatException);
  });

  test('cleanOptionalStrings drops blanks and case-insensitive duplicates', () {
    final cleaned = cleanOptionalStrings([
      '  Dart ',
      '',
      null,
      'dart',
      'Flutter',
    ]);
    expect(cleaned, ['Dart', 'Flutter']);
  });
}
