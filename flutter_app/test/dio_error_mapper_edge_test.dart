import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';

class _CustomAppException extends AppException {
  const _CustomAppException({required super.message});
}

DioException _dio({
  DioExceptionType type = DioExceptionType.unknown,
  int? statusCode,
  Object? data,
  Object? error,
}) {
  final options = RequestOptions(path: '/api/test');
  return DioException(
    requestOptions: options,
    type: type,
    error: error,
    response: statusCode == null && data == null
        ? null
        : Response(
            requestOptions: options,
            statusCode: statusCode,
            data: data,
          ),
  );
}

void main() {
  group('mapDioError transport and timeout classification', () {
    test('maps every timeout type to a timeout failure', () {
      for (final type in [
        DioExceptionType.connectionTimeout,
        DioExceptionType.sendTimeout,
        DioExceptionType.receiveTimeout,
      ]) {
        final failure = mapDioError(_dio(type: type));
        expect(failure, isA<TimeoutFailure>(), reason: '$type');
        expect(failure.code, 408);
        expect(failure.message, contains('took too long'));
      }
    });

    test('maps connection and certificate errors to network failures', () {
      for (final type in [
        DioExceptionType.connectionError,
        DioExceptionType.badCertificate,
        DioExceptionType.unknown,
      ]) {
        final failure = mapDioError(_dio(type: type));
        expect(failure, isA<NetworkFailure>(), reason: '$type');
        expect(failure.message, contains('Could not reach the server'));
      }
    });
  });

  group('mapDioError status fallback mapping', () {
    final cases = <int, Matcher>{
      401: isA<AuthFailure>(),
      403: isA<PermissionFailure>(),
      404: isA<NotFoundFailure>(),
      408: isA<TimeoutFailure>(),
      409: isA<ValidationFailure>(),
      422: isA<ValidationFailure>(),
      429: isA<RateLimitFailure>(),
      500: isA<ServerFailure>(),
    };

    test('classifies status codes into domain failures', () {
      for (final entry in cases.entries) {
        final failure = mapDioError(
          _dio(
            statusCode: entry.key,
            data: {
              'success': false,
              'message': 'status ${entry.key}',
            },
          ),
        );
        expect(failure, entry.value, reason: '${entry.key}');
        expect(failure.code, entry.key);
        expect(failure.message, 'status ${entry.key}');
      }
    });

    test('uses plain text error bodies and ignores HTML bodies', () {
      final plain = mapDioError(
        _dio(statusCode: 400, data: '  quota exceeded  '),
      );
      expect(plain.message, 'quota exceeded');

      final html = mapDioError(
        _dio(statusCode: 400, data: '<html>gateway error</html>'),
      );
      expect(html.message, isNot(contains('<html>')));
    });

    test('skips malformed error entries and falls back to the generic copy',
        () {
      final failure = mapDioError(
        _dio(
          type: DioExceptionType.cancel,
          data: 42,
        ),
        fallbackMessage: 'custom fallback',
      );
      expect(failure, isA<ServerFailure>());
      expect(failure.message, 'custom fallback');

      final listError = mapDioError(
        _dio(
          statusCode: 400,
          data: {
            'errors': [
              {'message': 42},
              'not a map',
              {'message': '  real problem  '},
            ],
          },
        ),
      );
      expect(listError.message, 'real problem');
    });
  });

  group('mapDioError embedded AppExceptions', () {
    test('maps each concrete AppException to its failure variant', () {
      final mappings = <AppException, Matcher>{
        const AuthException(message: 'auth'): isA<AuthFailure>(),
        const ValidationException(message: 'validation'):
            isA<ValidationFailure>(),
        const NetworkException(message: 'network'): isA<NetworkFailure>(),
        const CacheException(message: 'cache'): isA<CacheFailure>(),
        const TimeoutException(message: 'timeout'): isA<TimeoutFailure>(),
        const RateLimitException(message: 'rate'): isA<RateLimitFailure>(),
        const PermissionException(message: 'perm'): isA<PermissionFailure>(),
        const NotFoundException(message: 'nf'): isA<NotFoundFailure>(),
        const ConflictException(message: 'conflict'):
            isA<ValidationFailure>(),
        const AiProcessingException(message: 'ai'):
            isA<AiProcessingFailure>(),
        const ServerException(message: 'server'): isA<ServerFailure>(),
        const _CustomAppException(message: 'custom'): isA<ServerFailure>(),
      };

      for (final entry in mappings.entries) {
        final failure = mapDioError(_dio(error: entry.key));
        expect(failure, entry.value, reason: '${entry.key}');
        expect(failure.message, entry.key.message);
      }
    });
  });

  group('retry helpers', () {
    test('isRetryableStatusCode only accepts 408, 429 and 5xx', () {
      expect(isRetryableStatusCode(null), isFalse);
      expect(isRetryableStatusCode(400), isFalse);
      expect(isRetryableStatusCode(404), isFalse);
      expect(isRetryableStatusCode(408), isTrue);
      expect(isRetryableStatusCode(429), isTrue);
      expect(isRetryableStatusCode(500), isTrue);
      expect(isRetryableStatusCode(503), isTrue);
    });

    test('isRetryableDioError combines transport types and status policy', () {
      for (final type in [
        DioExceptionType.connectionTimeout,
        DioExceptionType.sendTimeout,
        DioExceptionType.receiveTimeout,
        DioExceptionType.connectionError,
      ]) {
        expect(isRetryableDioError(_dio(type: type)), isTrue, reason: '$type');
      }
      expect(
        isRetryableDioError(
          _dio(type: DioExceptionType.badResponse, statusCode: 503),
        ),
        isTrue,
      );
      expect(
        isRetryableDioError(
          _dio(type: DioExceptionType.badResponse, statusCode: 400),
        ),
        isFalse,
      );
      expect(
        isRetryableDioError(_dio(type: DioExceptionType.cancel)),
        isFalse,
      );
    });
  });
}
