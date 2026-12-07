import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';

void main() {
  group('ApiConstants job analytics', () {
    test('points at the backend summary endpoint', () {
      expect(ApiConstants.jobsAnalytics, endsWith('/jobs/analytics/summary'));
    });
  });

  group('ApiHeaders', () {
    test('blank platform and language values are omitted', () {
      final headers = ApiHeaders.defaultHeaders(
        token: 'token',
        language: '   ',
        platform: '',
      );
      expect(headers.containsKey(ApiHeaders.acceptLanguage), isFalse);
      expect(headers.containsKey(ApiHeaders.clientPlatform), isFalse);
      expect(headers[ApiHeaders.authorization], 'Bearer token');
    });
  });
}
