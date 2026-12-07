import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';

void main() {
  group('asJsonMap', () {
    test('returns typed maps unchanged', () {
      final map = <String, dynamic>{'success': true};
      expect(identical(asJsonMap(map), map), isTrue);
    });

    test('converts loosely typed maps', () {
      final loose = <dynamic, dynamic>{'success': true, 'data': 1};
      expect(asJsonMap(loose), {'success': true, 'data': 1});
    });

    test('throws a catchable FormatException with endpoint context', () {
      expect(
        () => asJsonMap('not-json', endpoint: '/jobs'),
        throwsA(
          isA<FormatException>().having(
            (e) => e.message,
            'message',
            contains('/jobs'),
          ),
        ),
      );
    });
  });

  group('asJsonMapOrEmptySuccess', () {
    test('treats null and blank bodies as an empty success envelope', () {
      expect(asJsonMapOrEmptySuccess(null), {'success': true});
      expect(asJsonMapOrEmptySuccess('   '), {'success': true});
    });

    test('parses a real body normally', () {
      expect(
        asJsonMapOrEmptySuccess({'success': false, 'message': 'nope'}),
        {'success': false, 'message': 'nope'},
      );
    });
  });

  group('cleanOptionalString', () {
    test('trims values and maps blanks to null', () {
      expect(cleanOptionalString('  hello '), 'hello');
      expect(cleanOptionalString('   '), isNull);
      expect(cleanOptionalString(null), isNull);
    });
  });

  group('envelope wrapping', () {
    test('wrapEnvelopeObject extracts data', () {
      final ok = wrapEnvelopeObject<int>(
        {'success': true, 'data': {'value': 7}},
        (json) => json['value'] as int,
        fallbackMessage: 'fallback',
      );
      expect(ok.fold((_) => null, (value) => value), 7);
    });

    test('wrapEnvelopeObject maps a failure envelope to a Failure', () {
      final result = wrapEnvelopeObject<int>(
        {'success': false, 'message': 'nope'},
        (json) => 1,
        fallbackMessage: 'fallback',
      );
      expect(result, isA<Left<Failure, int>>());
    });

    test('wrapEnvelopeList returns an empty list for a success envelope', () {
      final result = wrapEnvelopeList<int>(
        {'success': true},
        (json) => json['value'] as int,
        fallbackMessage: 'fallback',
      );
      expect(result.fold((_) => null, (value) => value), isEmpty);
    });
  });
}
