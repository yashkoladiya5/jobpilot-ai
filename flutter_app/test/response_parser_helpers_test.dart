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
    expect(asDoubleField(json, 'nan', fallback: 0), 0);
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
    expect(asBoolField(json, 'nan', fallback: false), isFalse);
    expect(asBoolField(json, 'inf', fallback: true), isTrue);
  });
}
