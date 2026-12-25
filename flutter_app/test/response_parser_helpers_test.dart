import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

void main() {
  test('asStringField trims and falls back for blank values', () {
    final json = {'name': '  Ada  ', 'empty': '   ', 'number': 3};
    expect(asStringField(json, 'name'), 'Ada');
    expect(asStringField(json, 'empty', fallback: 'n/a'), 'n/a');
    expect(asStringField(json, 'number', fallback: 'n/a'), 'n/a');
  });

  test('asDoubleField parses numeric strings and rejects NaN', () {
    final json = {'score': '82.5', 'bad': 'nope', 'nan': double.nan};
    expect(asDoubleField(json, 'score'), 82.5);
    expect(asDoubleField(json, 'bad', fallback: -1), -1);
    expect(asDoubleField(json, 'nan'), 0);
  });

  test('asBoolField tolerates 0/1 and true/false strings', () {
    final json = {'a': 1, 'b': 0, 'c': 'TRUE', 'd': 'false', 'e': null};
    expect(asBoolField(json, 'a'), isTrue);
    expect(asBoolField(json, 'b'), isFalse);
    expect(asBoolField(json, 'c'), isTrue);
    expect(asBoolField(json, 'd', fallback: true), isFalse);
    expect(asBoolField(json, 'e', fallback: true), isTrue);
  });

  test('asJsonMap and asJsonList normalize non-string keys to FormatException', () {
    expect(() => asJsonMap({1: 'x'}), throwsFormatException);
    expect(() => asJsonList([{1: 'x'}]), throwsFormatException);
    expect(asJsonMap({'a': 1}), {'a': 1});
    expect(asJsonList([{'a': 1}]), [{'a': 1}]);
  });

  test('asBoolField falls back for non-finite numbers', () {
    final json = {'nan': double.nan, 'inf': double.infinity};
    expect(asBoolField(json, 'nan'), isFalse);
    expect(asBoolField(json, 'inf', fallback: true), isTrue);
  });

  test('asIntField accepts non-negative ints, numeric strings, and truncates', () {
    final json = {
      'int': 42,
      'zero': 0,
      'double': 7.9,
      'str': ' 13 ',
    };
    expect(asIntField(json, 'int'), 42);
    expect(asIntField(json, 'zero'), 0);
    // A finite double truncates toward zero rather than rounding.
    expect(asIntField(json, 'double'), 7);
    expect(asIntField(json, 'str'), 13);
  });

  test('asIntField rejects negatives, non-numbers, and missing keys', () {
    final json = {
      'negStr': '-5',
      'neg': -3,
      'nan': double.nan,
      'text': 'abc',
      'missing': null,
    };
    // Negative values fall through to the fallback instead of passing through.
    expect(asIntField(json, 'negStr', fallback: 1), 1);
    expect(asIntField(json, 'neg', fallback: 1), 1);
    expect(asIntField(json, 'nan', fallback: 9), 9);
    expect(asIntField(json, 'text', fallback: 9), 9);
    expect(asIntField(json, 'missing', fallback: 5), 5);
    // An absent key uses the default fallback of 0.
    expect(asIntField(json, 'absent'), 0);
  });
}
