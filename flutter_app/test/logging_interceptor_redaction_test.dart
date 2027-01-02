import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/network/interceptors.dart';

void main() {
  final interceptor = LoggingInterceptor();

  group('LoggingInterceptor value redaction', () {
    test('masks bearer tokens and JWTs inside free-form strings', () {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ1MSJ9.signature';
      expect(
        interceptor.redactSensitiveText('Authorization: Bearer $jwt'),
        'Authorization: Bearer [redacted]',
      );
      expect(interceptor.redactSensitiveText(jwt), '[redacted]');
    });

    test('masks secret query parameters while keeping safe ones', () {
      expect(
        interceptor.redactSensitiveText(
          'https://api.test/jobs?access_token=abc123&page=2',
        ),
        'https://api.test/jobs?access_token=[redacted]&page=2',
      );
      expect(
        interceptor.redactSensitiveText('api_key=secret&x-api-key=other'),
        'api_key=[redacted]&x-api-key=[redacted]',
      );
    });

    test('redactForLogging applies value redaction to maps and lists', () {
      final redacted = interceptor.redactForLogging({
        'note': 'token=abc123',
        'nested': ['Bearer secret-value'],
        'password': 'hunter2',
      }) as Map;

      expect(redacted['note'], 'token=[redacted]');
      expect(redacted['nested'], ['Bearer [redacted]']);
      expect(redacted['password'], '••••••');
    });

    test('truncates oversized strings after redacting secrets', () {
      final long = 'x' * 600;
      final result = interceptor.redactForLogging('token=secret $long') as String;
      expect(result.length, lessThanOrEqualTo(500 + '…[truncated]'.length));
      expect(result.contains('secret '), isFalse);
      expect(result.endsWith('…[truncated]'), isTrue);
    });
  });
}
