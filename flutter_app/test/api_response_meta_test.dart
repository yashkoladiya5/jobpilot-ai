import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';

void main() {
  const response = ApiResponseModel<String>(
    success: true,
    message: 'ok',
    data: 'payload',
    meta: {'page': '3', 'total': 42, 'next': '  /jobs?page=4 '},
  );

  test('metaInt parses numeric strings and falls back safely', () {
    expect(response.metaInt('total', 0), 42);
    expect(response.metaInt('page', 1), 3);
    expect(response.metaInt('missing', 7), 7);
  });

  test('metaString trims values and falls back for blanks', () {
    expect(response.metaString('next', ''), '/jobs?page=4');
    expect(response.metaString('missing', 'fallback'), 'fallback');
  });
}
