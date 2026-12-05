import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';

void main() {
  group('FailureX helpers', () {
    test('isRetryable covers transient failures only', () {
      expect(
        const Failure.serverFailure(message: 'boom').isRetryable,
        isTrue,
      );
      expect(
        const Failure.networkFailure(message: 'offline').isRetryable,
        isTrue,
      );
      expect(
        const Failure.validationFailure(message: 'bad').isRetryable,
        isFalse,
      );
    });

    test('isAuthRelated identifies auth and unauthorized failures', () {
      expect(const Failure.authFailure(message: 'expired').isAuthRelated, isTrue);
      expect(
        const Failure.unauthorizedFailure(message: 'denied').isAuthRelated,
        isTrue,
      );
      expect(const Failure.cacheFailure(message: 'stale').isAuthRelated, isFalse);
    });

    test('userMessage never renders an empty string', () {
      expect(const Failure.serverFailure(message: '  ').userMessage,
          'Something went wrong. Please try again.');
      expect(const Failure.serverFailure(message: ' Server down ').userMessage,
          'Server down');
    });
  });

  group('AppException helpers', () {
    test('retryability matches exception class', () {
      expect(const TimeoutException(message: 'slow').isRetryable, isTrue);
      expect(
        const RateLimitException(message: 'slow down').isRetryable,
        isTrue,
      );
      expect(const AuthException(message: 'no').isRetryable, isFalse);
    });

    test('userMessage falls back for blank messages', () {
      expect(const CacheException(message: ' ').userMessage,
          'Something went wrong. Please try again.');
      expect(const CacheException(message: 'miss').userMessage, 'miss');
    });

    test('RateLimitException reports retry metadata', () {
      const error = RateLimitException(
        message: 'Too many requests',
        statusCode: 429,
        retryAfterSeconds: 30,
      );

      expect(error.retryAfterSeconds, 30);
      expect(error.toString(), contains('retryAfter: 30'));
    });
  });
}
