import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

void main() {
  group('AppConstants pagination helpers', () {
    test('clampPageSize clamps into the supported range', () {
      expect(AppConstants.clampPageSize(0), 1);
      expect(AppConstants.clampPageSize(-10), 1);
      expect(AppConstants.clampPageSize(20), 20);
      expect(AppConstants.clampPageSize(10_000), AppConstants.maxPageSize);
    });

    test('clampPage never returns less than 1', () {
      expect(AppConstants.clampPage(0), 1);
      expect(AppConstants.clampPage(-3), 1);
      expect(AppConstants.clampPage(7), 7);
    });

    test('megabytesFor rounds up to whole megabytes', () {
      expect(AppConstants.megabytesFor(0), 0);
      expect(AppConstants.megabytesFor(1024), 1);
      expect(AppConstants.megabytesFor((1024 * 1024) + 1), 2);
    });
  });

  group('ApiConstants paged builders', () {
    test('jobsPaged clamps page and limit into the URL', () {
      final url = ApiConstants.jobsPaged(page: 0, limit: 1000);
      expect(url, contains('page=1'));
      expect(url, contains('limit=${AppConstants.maxPageSize}'));
    });

    test('jobsSearch encodes the query and clamps pagination', () {
      final url = ApiConstants.jobsSearch(
        'flutter & dart',
        page: 2,
        limit: 5,
      );
      expect(url, contains('search=flutter+%26+dart'));
      expect(url, contains('page=2'));
      expect(url, contains('limit=5'));
    });
  });

  group('ApiHeaders.hasBearerToken', () {
    test('detects a real bearer token only', () {
      expect(
        ApiHeaders.hasBearerToken(
          ApiHeaders.defaultHeaders(token: 'abc.def.ghi'),
        ),
        true,
      );
      expect(ApiHeaders.hasBearerToken(ApiHeaders.defaultHeaders()), false);
      expect(
        ApiHeaders.hasBearerToken({ApiHeaders.authorization: 'Bearer '}),
        false,
      );
    });
  });
}
