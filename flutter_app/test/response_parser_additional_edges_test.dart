import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

void main() {
  test('asJsonMapOrEmptySuccess treats null and blank bodies as success', () {
    expect(asJsonMapOrEmptySuccess(null), {'success': true});
    expect(asJsonMapOrEmptySuccess('   '), {'success': true});
    expect(asJsonMapOrEmptySuccess({'ok': true}), {'ok': true});

    expect(
      () => asJsonMapOrEmptySuccess(
        ['not', 'a', 'map'],
        endpoint: '/resumes',
      ),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains('/resumes'),
        ),
      ),
    );
  });

  test('asJsonMap accepts loosely typed maps with string keys', () {
    final looselyTyped = <dynamic, dynamic>{'name': 'Ada', 'score': 93};
    expect(asJsonMap(looselyTyped), {'name': 'Ada', 'score': 93});
    expect(
      () => asJsonMap(42, endpoint: '/stats'),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains('Expected a JSON object response from /stats'),
        ),
      ),
    );
  });

  test('asJsonList returns an empty list only for null payloads', () {
    expect(asJsonList(null), isEmpty);
    expect(
      () => asJsonList('<xml/>', endpoint: '/jobs'),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains('/jobs'),
        ),
      ),
    );
  });

  test('asDoubleField accepts ints and rejects non-finite strings', () {
    final json = {
      'int': 4,
      'spaced': ' 2.5 ',
      'inf': 'Infinity',
      'nan': 'NaN',
      'bool': true,
    };
    expect(asDoubleField(json, 'int'), 4.0);
    expect(asDoubleField(json, 'spaced'), 2.5);
    expect(asDoubleField(json, 'inf', fallback: -1), -1);
    expect(asDoubleField(json, 'nan', fallback: -1), -1);
    expect(asDoubleField(json, 'bool', fallback: 9), 9);
  });

  test('asIntField parses integral doubles and rejects fractional or negative',
      () {
    final json = {
      'int': 7,
      'double': 4.9,
      'stringDouble': ' 12.0 ',
      'fractionalString': '12.7',
      'negative': '-3',
      'negativeDouble': -1.0,
      'infinity': 'Infinity',
      'nan': 'NaN',
      'bool': true,
      'blank': '  ',
      'list': [1],
    };
    expect(asIntField(json, 'int'), 7);
    expect(asIntField(json, 'double'), 4);
    expect(asIntField(json, 'stringDouble'), 12);
    expect(asIntField(json, 'fractionalString'), 12);
    expect(asIntField(json, 'negative', fallback: 5), 5);
    expect(asIntField(json, 'negativeDouble', fallback: 5), 5);
    expect(asIntField(json, 'infinity', fallback: 5), 5);
    expect(asIntField(json, 'nan', fallback: 5), 5);
    expect(asIntField(json, 'bool', fallback: 5), 5);
    expect(asIntField(json, 'blank', fallback: 5), 5);
    expect(asIntField(json, 'list', fallback: 5), 5);
    expect(asIntField(json, 'missing', fallback: 5), 5);
  });

  test('asBoolField handles negative numbers and trims string variants', () {
    final json = {
      'neg': -2,
      'positive': 3,
      'padded': ' 1 ',
      'word': ' False ',
      'other': 'maybe',
      'list': [true],
    };
    expect(asBoolField(json, 'neg'), isTrue);
    expect(asBoolField(json, 'positive'), isTrue);
    expect(asBoolField(json, 'padded'), isTrue);
    expect(asBoolField(json, 'word', fallback: true), isFalse);
    expect(asBoolField(json, 'other', fallback: true), isTrue);
    expect(asBoolField(json, 'list', fallback: true), isTrue);
  });

  test('asDateField validates timezone offsets and time bounds', () {
    expect(
      asDateField({'at': '2026-02-03T10:00:00+05:30'}, 'at'),
      DateTime.utc(2026, 2, 3, 4, 30),
    );
    expect(
      asDateField({'at': '2026-02-03T10:00:00-0800'}, 'at'),
      DateTime.utc(2026, 2, 3, 18),
    );
    for (final bad in [
      '2026-02-03T10:00:00+24:00',
      '2026-02-03T10:00:00+00:60',
      '2026-02-03T24:00:00',
      '2026-02-03T10:60:00',
      '2026-02-03T10:00:60',
      '2026-02-30T10:00:00',
      '2026-02-03 trailing',
      12345,
    ]) {
      expect(asDateField({'at': bad}, 'at'), isNull, reason: '$bad');
    }
  });
}
