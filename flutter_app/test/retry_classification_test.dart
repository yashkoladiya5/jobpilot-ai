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

  test('408 Request Timeout responses are retryable', () {
    // The shared status policy treats 408 as transient; the Dio wrapper must
    // agree instead of hand-rolling a narrower list.
    final error = DioException(
      requestOptions: _options(),
      type: DioExceptionType.badResponse,
      response: Response(requestOptions: _options(), statusCode: 408),
    );
    expect(isRetryableDioError(error), isTrue);
  });

  test('a bad response without a status is not retryable', () {
    final error = DioException(
      requestOptions: _options(),
      type: DioExceptionType.badResponse,
    );
    expect(isRetryableDioError(error), isFalse);
  });

  test('isRetryableStatusCode mirrors the Dio wrapper policy', () {
    expect(isRetryableStatusCode(null), isFalse);
    expect(isRetryableStatusCode(408), isTrue);
    expect(isRetryableStatusCode(429), isTrue);
    expect(isRetryableStatusCode(500), isTrue);
    expect(isRetryableStatusCode(503), isTrue);
    expect(isRetryableStatusCode(400), isFalse);
    expect(isRetryableStatusCode(401), isFalse);
    expect(isRetryableStatusCode(404), isFalse);
    expect(isRetryableStatusCode(200), isFalse);
    // Only true 5xx statuses are retryable; 600 is not an HTTP error class.
    expect(isRetryableStatusCode(599), isTrue);
    expect(isRetryableStatusCode(600), isFalse);
  });
}
