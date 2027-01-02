import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/network/interceptors.dart';

class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this.statusCode, this.body);

  final int statusCode;
  final Map<String, dynamic> body;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async =>
      ResponseBody.fromString(
        jsonEncode(body),
        statusCode,
        headers: {
          'content-type': ['application/json'],
        },
      );

  @override
  void close({bool force = false}) {}
}

Dio _dioWith(_FakeAdapter adapter) {
  final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
  dio.httpClientAdapter = adapter;
  dio.interceptors.add(ErrorInterceptor());
  return dio;
}

void main() {
  group('ErrorInterceptor 408 handling', () {
    test('maps a 408 response to TimeoutException with the backend message',
        () async {
      final dio = _dioWith(
        _FakeAdapter(408, {'success': false, 'message': 'Upstream slow'}),
      );

      await expectLater(
        dio.get<dynamic>('/jobs'),
        throwsA(
          isA<DioException>().having(
            (error) => error.error,
            'error',
            isA<TimeoutException>()
                .having((e) => e.statusCode, 'statusCode', 408)
                .having((e) => e.message, 'message', 'Upstream slow')
                .having((e) => e.isRetryable, 'isRetryable', true),
          ),
        ),
      );
    });

    test('falls back to timeout copy when the 408 body has no message',
        () async {
      final dio = _dioWith(_FakeAdapter(408, const {}));

      await expectLater(
        dio.get<dynamic>('/jobs'),
        throwsA(
          isA<DioException>().having(
            (error) => error.error,
            'error',
            isA<TimeoutException>().having(
              (e) => e.message,
              'message',
              contains('timed out'),
            ),
          ),
        ),
      );
    });
  });
}
