import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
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

  test('envelopeFailure surfaces the backend message as a server failure', () {
    const failed = ApiResponseModel<dynamic>(
      success: false,
      message: 'Backend says no',
    );
    final failure = envelopeFailure(failed, 'fallback');
    expect(failure, isA<Failure>());
    expect(failure.userMessage, 'Backend says no');
  });

  test('envelopeFailure falls back when the backend message is blank', () {
    const blank = ApiResponseModel<dynamic>(success: false, message: '   ');
    final failure = envelopeFailure(blank, 'Something went wrong');
    expect(failure.userMessage, 'Something went wrong');
  });

  test('envelopeFailure prefers the first field error over the message', () {
    const withErrors = ApiResponseModel<dynamic>(
      success: false,
      message: 'envelope message',
      errors: ['first field error', 'second'],
    );
    final failure = envelopeFailure(withErrors, 'fallback');
    expect(failure.userMessage, 'first field error');
  });
}
