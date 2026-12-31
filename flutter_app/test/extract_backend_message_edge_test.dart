import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/network/interceptors.dart';

DioException _badResponse(Object? data) {
  final options = RequestOptions(path: '/x');
  return DioException(
    requestOptions: options,
    type: DioExceptionType.badResponse,
    response: Response<dynamic>(
      requestOptions: options,
      statusCode: 400,
      data: data,
    ),
  );
}

void main() {
  test('scans every validation error entry for a usable message', () {
    expect(
      extractBackendMessage(_badResponse({
        'errors': [
          {'field': 'email'},
          {'message': '   '},
          {'message': '  Email is already registered  '},
        ],
      })),
      'Email is already registered',
    );
  });

  test('ignores non-map validation entries and returns null when none match',
      () {
    expect(
      extractBackendMessage(_badResponse({
        'errors': ['plain entry', 42, {'message': 123}],
      })),
      isNull,
    );
  });

  test('falls back from blank message to trimmed error text', () {
    expect(
      extractBackendMessage(_badResponse({
        'message': '   ',
        'error': '  Quota exceeded  ',
      })),
      'Quota exceeded',
    );
  });

  test('trims plain-text bodies and rejects HTML error pages', () {
    expect(
      extractBackendMessage(_badResponse('  plain failure  ')),
      'plain failure',
    );
    expect(
      extractBackendMessage(_badResponse('   <html>oops</html>')),
      isNull,
    );
  });
}
