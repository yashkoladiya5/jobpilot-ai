import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';

void main() {
  group('RateLimitException.parseRetryAfter', () {
    test('parses plain seconds and clamps them into a safe range', () {
      expect(RateLimitException.parseRetryAfter('30'), 30);
      expect(RateLimitException.parseRetryAfter('0'), 0);
      // Negative values clamp to zero instead of producing a negative delay.
      expect(RateLimitException.parseRetryAfter('-5'), 0);
      // Absurdly large hints clamp to one day.
      expect(RateLimitException.parseRetryAfter('999999'), 24 * 60 * 60);
    });

    test('trims surrounding whitespace before parsing', () {
      expect(RateLimitException.parseRetryAfter('  45  '), 45);
    });

    test('parses HTTP-date hints relative to now', () {
      final future = DateTime.now().add(const Duration(hours: 1));
      final parsed =
          RateLimitException.parseRetryAfter(future.toIso8601String());
      expect(parsed, isNotNull);
      // Allow scheduler jitter but stay near the one-hour hint.
      expect(parsed!, greaterThanOrEqualTo(3500));
      expect(parsed, lessThanOrEqualTo(3600));

      // A date in the past clamps to zero rather than going negative.
      final past = DateTime.now().subtract(const Duration(hours: 2));
      expect(RateLimitException.parseRetryAfter(past.toIso8601String()), 0);
    });

    test('returns null for missing or unusable values', () {
      expect(RateLimitException.parseRetryAfter(null), isNull);
      expect(RateLimitException.parseRetryAfter(''), isNull);
      expect(RateLimitException.parseRetryAfter('   '), isNull);
      expect(RateLimitException.parseRetryAfter('soon'), isNull);
    });

    test('exposes the parsed hint as a Duration through the field', () {
      const exception = RateLimitException(
        message: 'Rate limited',
        statusCode: 429,
        retryAfterSeconds: 30,
      );
      expect(exception.retryAfter, const Duration(seconds: 30));
      expect(
        const RateLimitException(message: 'Rate limited', statusCode: 429)
            .retryAfter,
        isNull,
      );
    });
  });
}