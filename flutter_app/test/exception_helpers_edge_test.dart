import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';

void main() {
  group('AppException classification matrix', () {
    final cases = <String, AppException>{
      'server': const ServerException(message: 'server', statusCode: 500),
      'network': const NetworkException(message: 'network'),
      'auth': const AuthException(message: 'auth', statusCode: 401),
      'validation':
          const ValidationException(message: 'validation', statusCode: 422),
      'cache': const CacheException(message: 'cache'),
      'ai': const AiProcessingException(message: 'ai', modelError: 'model'),
      'timeout': const TimeoutException(message: 'timeout'),
      'permission':
          const PermissionException(message: 'permission', statusCode: 403),
      'rateLimit':
          const RateLimitException(message: 'rateLimit', statusCode: 429),
      'notFound':
          const NotFoundException(message: 'notFound', statusCode: 404),
      'conflict':
          const ConflictException(message: 'conflict', statusCode: 409),
    };

    test('retryable covers transport, timeout, rate-limit and server errors',
        () {
      expect(
        cases.entries
            .where((entry) => entry.value.isRetryable)
            .map((entry) => entry.key)
            .toSet(),
        {'server', 'network', 'timeout', 'rateLimit'},
      );
    });

    test('domain predicates identify specific exception categories', () {
      expect(
        cases.entries
            .where((entry) => entry.value.isNotFound)
            .map((entry) => entry.key)
            .toSet(),
        {'notFound'},
      );
      expect(
        cases.entries
            .where((entry) => entry.value.isConflict)
            .map((entry) => entry.key)
            .toSet(),
        {'conflict'},
      );
      expect(
        cases.entries
            .where((entry) => entry.value.isRateLimited)
            .map((entry) => entry.key)
            .toSet(),
        {'rateLimit'},
      );
      expect(
        cases.entries
            .where((entry) => entry.value.isValidationRelated)
            .map((entry) => entry.key)
            .toSet(),
        {'validation', 'conflict'},
      );
    });

    test('isAuthRelated also treats any 401 status as auth related', () {
      expect(const AuthException(message: 'auth').isAuthRelated, isTrue);
      expect(
        const ServerException(message: 'token', statusCode: 401).isAuthRelated,
        isTrue,
      );
      expect(
        const ServerException(message: 'other', statusCode: 403)
            .isAuthRelated,
        isFalse,
      );
    });

    test('isServerError covers server exceptions and 5xx status codes', () {
      expect(const ServerException(message: 'down').isServerError, isTrue);
      expect(
        const ValidationException(message: 'bad gateway', statusCode: 502)
            .isServerError,
        isTrue,
      );
      expect(
        const ValidationException(message: 'bad', statusCode: 422)
            .isServerError,
        isFalse,
      );
      expect(
        const CacheException(message: 'no status').isServerError,
        isFalse,
      );
      expect(
        const ValidationException(message: 'weird', statusCode: 600)
            .isServerError,
        isFalse,
      );
    });

    test('userMessage trims and falls back for blank messages', () {
      expect(
        const ValidationException(message: '  Trim me  ').userMessage,
        'Trim me',
      );
      expect(
        const NotFoundException(message: '\n').userMessage,
        'Something went wrong. Please try again.',
      );
    });
  });

  group('Exception toString and retry metadata', () {
    test('formats every exception type with its fields', () {
      expect(
        const ValidationException(message: 'bad', statusCode: 422).toString(),
        'ValidationException: bad (statusCode: 422)',
      );
      expect(
        const CacheException(message: 'miss', statusCode: 1).toString(),
        'CacheException: miss (statusCode: 1)',
      );
      expect(
        const AiProcessingException(
          message: 'ai down',
          statusCode: 503,
          modelError: 'timeout',
        ).toString(),
        'AiProcessingException: ai down (statusCode: 503, modelError: timeout)',
      );
      expect(
        const TimeoutException(message: 'slow', statusCode: 408).toString(),
        'TimeoutException: slow (statusCode: 408)',
      );
      expect(
        const PermissionException(message: 'no', statusCode: 403).toString(),
        'PermissionException: no (statusCode: 403)',
      );
      expect(
        const RateLimitException(
          message: 'slow down',
          statusCode: 429,
          retryAfterSeconds: 5,
        ).toString(),
        'RateLimitException: slow down (statusCode: 429, retryAfter: 5)',
      );
      expect(
        const NotFoundException(message: 'gone', statusCode: 404).toString(),
        'NotFoundException: gone (statusCode: 404)',
      );
      expect(
        const ConflictException(message: 'dup', statusCode: 409).toString(),
        'ConflictException: dup (statusCode: 409)',
      );
    });

    test('retryCopy falls back for missing or non-positive delays', () {
      expect(
        const RateLimitException(message: 'limited').retryCopy,
        'Please try again later.',
      );
      expect(
        const RateLimitException(message: 'limited', retryAfterSeconds: 0)
            .retryCopy,
        'Please try again later.',
      );
      expect(
        const RateLimitException(message: 'limited', retryAfterSeconds: -2)
            .retryCopy,
        'Please try again later.',
      );
      expect(
        const RateLimitException(message: 'limited', retryAfterSeconds: 12)
            .retryCopy,
        'Try again in 12s.',
      );
    });

    test('AiProcessingException exposes its optional model error', () {
      const withModel = AiProcessingException(
        message: 'failed',
        modelError: 'context length',
      );
      const withoutModel = AiProcessingException(message: 'failed');

      expect(withModel.modelError, 'context length');
      expect(withoutModel.modelError, isNull);
    });
  });
}
