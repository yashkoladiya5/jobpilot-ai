import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/network/interceptors.dart';

class _FakeAdapter implements HttpClientAdapter {
  _FakeAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _json(Object payload, int status) => ResponseBody.fromString(
      jsonEncode(payload),
      status,
      headers: {
        'content-type': ['application/json'],
      },
    );

void main() {
  test('retries GET requests on 408 Request Timeout', () async {
    var attempts = 0;
    final adapter = _FakeAdapter((_) async {
      attempts++;
      if (attempts == 1) return _json({'message': 'timeout'}, 408);
      return _json({'ok': true}, 200);
    });
    final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
    dio.httpClientAdapter = adapter;
    dio.interceptors.add(RetryInterceptor(dio));

    final response = await dio.get<dynamic>('/jobs');

    expect(response.statusCode, 200);
    expect(attempts, 2);
  });

  test('retries GET requests on 500 server errors', () async {
    var attempts = 0;
    final adapter = _FakeAdapter((_) async {
      attempts++;
      if (attempts == 1) return _json({'message': 'boom'}, 500);
      return _json({'ok': true}, 200);
    });
    final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
    dio.httpClientAdapter = adapter;
    dio.interceptors.add(RetryInterceptor(dio));

    final response = await dio.get<dynamic>('/jobs');

    expect(response.statusCode, 200);
    expect(attempts, 2);
  });

  test('never retries a POST even on a retryable 500 status', () async {
    var attempts = 0;
    final adapter = _FakeAdapter((_) async {
      attempts++;
      return _json({'message': 'boom'}, 500);
    });
    final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
    dio.httpClientAdapter = adapter;
    dio.interceptors.add(RetryInterceptor(dio));

    await expectLater(
      dio.post<dynamic>('/jobs'),
      throwsA(isA<DioException>()),
    );
    expect(attempts, 1);
  });

  test('does not retry a 400 bad request', () async {
    var attempts = 0;
    final adapter = _FakeAdapter((_) async {
      attempts++;
      return _json({'message': 'bad'}, 400);
    });
    final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
    dio.httpClientAdapter = adapter;
    dio.interceptors.add(RetryInterceptor(dio));

    await expectLater(
      dio.get<dynamic>('/jobs'),
      throwsA(isA<DioException>()),
    );
    expect(attempts, 1);
  });
}
