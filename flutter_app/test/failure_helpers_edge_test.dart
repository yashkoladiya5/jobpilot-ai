import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';

void main() {
  group('FailureX classification matrix', () {
    final cases = <String, Failure>{
      'server': const Failure.serverFailure(message: 'server', code: 500),
      'network': const Failure.networkFailure(message: 'network', code: 0),
      'auth': const Failure.authFailure(message: 'auth', code: 401),
      'validation':
          const Failure.validationFailure(message: 'validation', code: 422),
      'cache': const Failure.cacheFailure(message: 'cache', code: 1),
      'notFound': const Failure.notFoundFailure(message: 'notFound', code: 404),
      'timeout': const Failure.timeoutFailure(message: 'timeout', code: 408),
      'ai': const Failure.aiProcessingFailure(message: 'ai', code: 503),
      'rateLimit':
          const Failure.rateLimitFailure(message: 'rateLimit', code: 429),
      'permission':
          const Failure.permissionFailure(message: 'permission', code: 403),
      'unknown': const Failure.unknownFailure(message: 'unknown', code: 9),
      'database':
          const Failure.databaseFailure(message: 'database', code: 500),
      'unauthorized':
          const Failure.unauthorizedFailure(message: 'unauthorized', code: 401),
    };

    test('isRetryable includes transient and server-side failures', () {
      final retryable = cases.entries
          .where((entry) => entry.value.isRetryable)
          .map((entry) => entry.key)
          .toSet();
      expect(
        retryable,
        {'server', 'network', 'timeout', 'rateLimit', 'database'},
      );
    });

    test('isTransient excludes hard server/database faults', () {
      final transient = cases.entries
          .where((entry) => entry.value.isTransient)
          .map((entry) => entry.key)
          .toSet();
      expect(transient, {'network', 'timeout', 'rateLimit'});
    });

    test('connectivity, auth and domain predicates classify correctly', () {
      expect(
        cases.entries
            .where((entry) => entry.value.isConnectivityRelated)
            .map((entry) => entry.key)
            .toSet(),
        {'network', 'timeout'},
      );
      expect(
        cases.entries
            .where((entry) => entry.value.isAuthRelated)
            .map((entry) => entry.key)
            .toSet(),
        {'auth', 'unauthorized'},
      );
      expect(
        cases.entries
            .where((entry) => entry.value.isValidationRelated)
            .map((entry) => entry.key)
            .toSet(),
        {'validation'},
      );
      expect(
        cases.entries
            .where((entry) => entry.value.isAiRelated)
            .map((entry) => entry.key)
            .toSet(),
        {'ai'},
      );
      expect('notFound', cases.entries
          .firstWhere((entry) => entry.value.isNotFound)
          .key);
      expect('permission', cases.entries
          .firstWhere((entry) => entry.value.isPermissionRelated)
          .key);
      expect('rateLimit', cases.entries
          .firstWhere((entry) => entry.value.isRateLimited)
          .key);
      expect('unauthorized', cases.entries
          .firstWhere((entry) => entry.value.isUnauthorized)
          .key);
    });

    test('statusCode exposes the optional code for every variant', () {
      expect(cases['server']!.statusCode, 500);
      expect(cases['network']!.statusCode, 0);
      expect(cases['notFound']!.statusCode, 404);
      expect(cases['unknown']!.statusCode, 9);
      expect(
        const Failure.serverFailure(message: 'no code').statusCode,
        isNull,
      );
    });

    test('userMessage trims text and falls back only for blank copy', () {
      expect(
        const Failure.validationFailure(message: '  Bad input  ').userMessage,
        'Bad input',
      );
      expect(
        const Failure.networkFailure(message: '\t').userMessage,
        'Something went wrong. Please try again.',
      );
    });
  });
}
