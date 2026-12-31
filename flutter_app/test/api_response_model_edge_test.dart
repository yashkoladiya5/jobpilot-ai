import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';

void main() {
  group('ApiResponseModel.fromJson edge cases', () {
    test('normalizes a TypeError from a mismatched payload', () {
      expect(
        () => ApiResponseModel<int>.fromJson(
          {'success': true, 'message': 'ok', 'data': 'not-an-int'},
          null,
        ),
        throwsA(isA<FormatException>()),
      );
    });

    test('drops non-string messages and non-map meta payloads', () {
      final response = ApiResponseModel<int>.fromJson(
        {
          'success': 'yes',
          'message': 42,
          'data': 7,
          'meta': ['not', 'a', 'map'],
          'errors': 'not-a-list',
        },
        null,
      );

      expect(response.success, isFalse);
      expect(response.message, '');
      expect(response.data, 7);
      expect(response.meta, isNull);
      expect(response.errors, isEmpty);
    });

    test('parses string and object errors, trims them and removes duplicates',
        () {
      final response = ApiResponseModel<void>.fromJson(
        {
          'success': false,
          'message': 'failed',
          'errors': [
            '  Email is invalid  ',
            {'message': 'email IS INVALID'},
            {'message': '  '},
            {'other': 'ignored'},
            '   ',
            {'message': 123},
            'Password is too weak',
          ],
        },
        null,
      );

      expect(response.errors, ['Email is invalid', 'Password is too weak']);
      expect(response.errorMessageOr('fallback'), 'Email is invalid');
    });

    test('caps the parsed error list at twenty distinct entries', () {
      final response = ApiResponseModel<void>.fromJson(
        {
          'success': false,
          'errors': [
            for (var i = 0; i < 25; i++) 'Error number $i',
          ],
        },
        null,
      );

      expect(response.errors, hasLength(20));
      expect(response.errors.first, 'Error number 0');
      expect(response.errors.last, 'Error number 19');
    });
  });

  group('meta readers and serialization', () {
    test('metaNumber rejects non-finite and unparseable values', () {
      const response = ApiResponseModel<void>(
        success: true,
        message: 'ok',
        meta: {
          'numeric': 4,
          'string': ' 12 ',
          'bad': 'abc',
          'nan': 'NaN',
          'infinity': double.infinity,
          'bool': true,
        },
      );

      expect(response.metaNumber('numeric', 0), 4);
      expect(response.metaNumber('string', 0), 12);
      expect(response.metaNumber('bad', 9), 9);
      expect(response.metaNumber('nan', 9), 9);
      expect(response.metaNumber('infinity', 9), 9);
      expect(response.metaNumber('bool', 9), 9);
      expect(response.metaInt('string', 0), 12);
      expect(response.metaString('numeric', 'fallback'), 'fallback');
    });

    test('toJson includes errors only when present', () {
      const clean = ApiResponseModel<int>(
        success: true,
        message: 'ok',
        data: 1,
        meta: {'page': 1},
      );
      final cleanJson = clean.toJson();
      expect(cleanJson['success'], isTrue);
      expect(cleanJson['data'], 1);
      expect(cleanJson['meta'], {'page': 1});
      expect(cleanJson.containsKey('errors'), isFalse);

      const failed = ApiResponseModel<int>(
        success: false,
        message: 'bad',
        errors: ['field'],
      );
      final failedJson = failed.toJson();
      expect(failedJson['errors'], ['field']);
      expect(failedJson['data'], isNull);
    });

    test('mapData preserves errors and transforms non-null data', () {
      const response = ApiResponseModel<int>(
        success: true,
        message: 'ok',
        data: 3,
        errors: ['warning'],
      );

      final mapped = response.mapData((value) => 'value:$value');

      expect(mapped.data, 'value:3');
      expect(mapped.errors, ['warning']);
    });
  });
}
