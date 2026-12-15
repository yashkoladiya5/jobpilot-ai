import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';

RequestOptions _options() => RequestOptions(path: '/jobs');

void main() {
  test('timeouts and connection errors are retryable', () {
    for (final type in [
      DioExceptionType.connectionTimeout,
      DioExceptionType.sendTimeout,
      DioExceptionType.receiveTimeout,
      DioExceptionType.connectionError,
    ]) {
      final error = DioException(requestOptions: _options(), type: type);
      expect(isRetryableDioError(error), isTrue, reason: '$type');
    }
  });

  test('429 and 5xx responses are retryable, 4xx are not', () {
    DioException withStatus(int status) => DioException(
          requestOptions: _options(),
          type: DioExceptionType.badResponse,
          response: Response(
            requestOptions: _options(),
            statusCode: status,
          ),
        );
    expect(isRetryableDioError(withStatus(429)), isTrue);
    expect(isRetryableDioError(withStatus(503)), isTrue);
    expect(isRetryableDioError(withStatus(400)), isFalse);
    expect(isRetryableDioError(withStatus(404)), isFalse);
  });
}
