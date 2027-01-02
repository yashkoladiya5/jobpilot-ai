import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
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

  group('parseJsonMap / parseJsonObject', () {
    test('parseJsonMap passes typed maps through and converts loose maps', () {
      final typed = <String, dynamic>{'a': 1};
      expect(identical(parseJsonMap(typed), typed), isTrue);
      // A Map that is not Map<String, dynamic> is converted, not rejected.
      expect(parseJsonMap(<String, int>{'a': 1}), {'a': 1});
    });

    test('parseJsonMap throws for non-map data', () {
      expect(() => parseJsonMap('text'), throwsFormatException);
      expect(() => parseJsonMap(null), throwsFormatException);
      expect(() => parseJsonMap([1, 2]), throwsFormatException);
    });

    test('parseJsonObject applies the converter to the parsed map', () {
      expect(parseJsonObject({'value': 5}, (json) => json['value'] as int), 5);
    });

    test('parseJsonObject propagates parse failures', () {
      expect(
        () => parseJsonObject('not-a-map', (json) => json),
        throwsFormatException,
      );
    });
  });

  group('wrapEnvelopeMap', () {
    test('returns the data map on a successful envelope', () {
      final result = wrapEnvelopeMap(
        {
          'success': true,
          'message': 'ok',
          'data': {'key': 'value'},
        },
        fallbackMessage: 'fallback',
      );
      expect(
        result.fold((f) => 'LEFT:${f.userMessage}', (data) => 'RIGHT:$data'),
        'RIGHT:{key: value}',
      );
    });

    test('surfaces a failed envelope as a left failure', () {
      final result = wrapEnvelopeMap(
        {'success': false, 'message': 'nope', 'data': null},
        fallbackMessage: 'fallback',
      );
      expect(
        result.fold((f) => 'LEFT:${f.userMessage}', (data) => 'RIGHT:$data'),
        'LEFT:nope',
      );
    });

    test('uses the fallback when the envelope carries no message', () {
      final result = wrapEnvelopeMap(
        {'success': false, 'data': null},
        fallbackMessage: 'fallback',
      );
      expect(
        result.fold((f) => 'LEFT:${f.userMessage}', (data) => 'RIGHT:$data'),
        'LEFT:fallback',
      );
    });
  });

  group('guardRepositoryCall', () {
    test('passes a successful action through unchanged', () async {
      Future<Either<Failure, int>> action() async => const Right(42);
      final result = await guardRepositoryCall(action);
      expect(result.fold((f) => 'LEFT', (v) => 'RIGHT:$v'), 'RIGHT:42');
    });

    test('maps a FormatException to a server failure', () async {
      Future<Either<Failure, int>> action() async {
        throw const FormatException('boom');
      }

      final result = await guardRepositoryCall(action);
      expect(
        result.fold((f) => f.userMessage, (_) => 'RIGHT'),
        contains('Invalid server response'),
      );
    });

    test('maps a ValidationException to a validation failure', () async {
      Future<Either<Failure, int>> action() async {
        throw const ValidationException(message: 'bad input');
      }

      final result = await guardRepositoryCall(action);
      expect(
        result.fold((f) => f.isValidationRelated, (_) => false),
        isTrue,
      );
    });

    test('maps an unexpected error to an unknown failure', () async {
      Future<Either<Failure, int>> action() async {
        throw Exception('oops');
      }

      final result = await guardRepositoryCall(action);
      expect(
        result.fold((f) => f.userMessage, (_) => 'RIGHT'),
        contains('Unexpected error'),
      );
    });
  });

  group('parseJsonList and wrapEnvelopeVoid', () {
    test('parseJsonList maps map items and drops non-map entries', () {
      final result = parseJsonList(
        [
          {'id': 1},
          'not-a-map',
          {'id': 2},
        ],
        (json) => json['id'] as int,
      );
      expect(result, [1, 2]);
    });

    test('parseJsonList throws for non-list data', () {
      expect(
        () => parseJsonList('not-a-list', (json) => json),
        throwsFormatException,
      );
      expect(
        () => parseJsonList(null, (json) => json),
        throwsFormatException,
      );
    });

    test('parseJsonMap and parseJsonList normalize non-string keys to FormatException',
        () {
      expect(
        () => parseJsonMap(<dynamic, dynamic>{1: 'value'}),
        throwsFormatException,
      );
      expect(
        () => parseJsonList(
          [
            <dynamic, dynamic>{1: 'value'},
          ],
          (json) => json,
        ),
        throwsFormatException,
      );
    });

    test('wrapEnvelopeVoid returns right on a successful envelope', () {
      final result = wrapEnvelopeVoid(
        {'success': true, 'message': 'ok', 'data': null},
        'fallback',
      );
      expect(
        result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
        'RIGHT',
      );
    });

    test('wrapEnvelopeVoid surfaces a failed envelope message', () {
      final result = wrapEnvelopeVoid(
        {'success': false, 'message': 'nope', 'data': null},
        'fallback',
      );
      expect(
        result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
        'LEFT:nope',
      );
    });
  });
}
