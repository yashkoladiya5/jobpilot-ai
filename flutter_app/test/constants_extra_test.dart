import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

void main() {
  group('AppBreakpoints', () {
    test('columnsFor resolves compact, medium, and expanded widths', () {
      expect(AppBreakpoints.columnsFor(400), 1);
      expect(AppBreakpoints.columnsFor(900), 2);
      expect(AppBreakpoints.columnsFor(1400), 3);
    });

    test('isCompact flags narrow viewports only', () {
      expect(AppBreakpoints.isCompact(599), isTrue);
      expect(AppBreakpoints.isCompact(600), isFalse);
    });
  });

  group('Upload constraints', () {
    test('max resume size mirrors the backend default and lists every supported mime type', () {
      // Must match the backend MAX_FILE_SIZE default (5 MB) so the client
      // never offers users a limit the server will reject.
      expect(AppConstants.maxResumeFileSizeBytes, 5 * 1024 * 1024);
      expect(AppConstants.maxResumeFileSizeMb, 5);
      expect(
        AppConstants.allowedResumeMimeTypes,
        containsAll(<String>[
          'application/pdf',
          'application/msword',
          'text/plain',
        ]),
      );
    });

    test('pagination defaults stay within the max page size', () {
      expect(AppConstants.defaultPageSize, lessThanOrEqualTo(
        AppConstants.maxPageSize,
      ));
    });
  });

  group('ApiConstants analytics coverage', () {
    test('newly exposed analytics endpoints point at the right paths', () {
      expect(ApiConstants.conversionFunnel, contains('/analytics/conversion-funnel'));
      expect(ApiConstants.rejectionAnalytics, contains('/analytics/rejections'));
      expect(ApiConstants.offerAnalytics, contains('/analytics/offers'));
      expect(ApiConstants.skillsGapAnalytics, contains('/analytics/skills-gap'));
      expect(ApiConstants.retentionAnalytics, contains('/analytics/retention'));
    });
  });

  group('ApiHeaders.defaultHeaders', () {
    test('omits auth and optional headers when not provided', () {
      final headers = ApiHeaders.defaultHeaders();

      expect(headers[ApiHeaders.contentType], 'application/json');
      expect(headers[ApiHeaders.clientVersion], ApiHeaders.appVersion);
      expect(headers.containsKey(ApiHeaders.authorization), isFalse);
      expect(headers.containsKey(ApiHeaders.acceptLanguage), isFalse);
    });

    test('includes trimmed auth, language, and platform headers', () {
      final headers = ApiHeaders.defaultHeaders(
        token: '  abc123 ',
        language: 'fr',
        platform: 'ios',
      );

      expect(headers[ApiHeaders.authorization], 'Bearer abc123');
      expect(headers[ApiHeaders.acceptLanguage], 'fr');
      expect(headers[ApiHeaders.clientPlatform], 'ios');
    });

    test('blank token is ignored rather than sent as an empty bearer', () {
      final headers = ApiHeaders.defaultHeaders(token: '   ');

      expect(headers.containsKey(ApiHeaders.authorization), isFalse);
    });
  });
}
