import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

void main() {
  group('DioClient configuration', () {
    test('uses the configured base url and timeout budgets', () {
      final client = DioClient();
      final options = client.dio.options;

      expect(options.baseUrl, AppConstants.apiBaseUrl);
      expect(options.connectTimeout, DioClient.connectTimeout);
      expect(options.sendTimeout, DioClient.requestTimeout);
      expect(options.receiveTimeout, DioClient.requestTimeout);
      // Connect budget is shorter than the full request budget.
      expect(
        DioClient.connectTimeout.inMilliseconds,
        lessThan(DioClient.requestTimeout.inMilliseconds),
      );
    });

    test('sends the required default headers', () {
      final client = DioClient();
      final headers = client.dio.options.headers;

      expect(headers[ApiHeaders.contentType], 'application/json');
      expect(headers[ApiHeaders.accept], 'application/json');
      expect(headers[ApiHeaders.acceptLanguage], AppConstants.defaultLanguageCode);
      expect(headers[ApiHeaders.clientVersion], ApiHeaders.appVersion);
      expect(
        headers[ApiHeaders.clientPlatform],
        isIn(['android', 'ios', 'macos', 'windows', 'linux', 'fuchsia', 'unknown']),
      );
    });

    test('registers interceptors in the required order', () {
      final client = DioClient();
      final types = client.dio.interceptors
          .map((interceptor) => interceptor.runtimeType.toString())
          // Dio prepends its own ImplyContentTypeInterceptor when none is
          // configured; only the app-registered chain is under test here.
          .where((name) => name != 'ImplyContentTypeInterceptor')
          .toList();

      // Metadata stamps the request id first so every later log line and
      // retry can quote it; error mapping runs last.
      expect(types, [
        'RequestMetadataInterceptor',
        'AuthInterceptor',
        'RetryInterceptor',
        'LoggingInterceptor',
        'ErrorInterceptor',
      ]);
    });
  });
}