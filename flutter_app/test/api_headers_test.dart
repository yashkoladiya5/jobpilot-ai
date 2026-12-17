import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

void main() {
  test('defaultHeaders includes bearer token only when non-blank', () {
    final anonymous = ApiHeaders.defaultHeaders();
    expect(anonymous.containsKey(ApiHeaders.authorization), isFalse);

    final authed = ApiHeaders.defaultHeaders(
      token: '  abc  ',
      language: 'en',
      platform: 'ios',
    );
    expect(authed[ApiHeaders.authorization], 'Bearer abc');
    expect(authed[ApiHeaders.acceptLanguage], 'en');
    expect(authed[ApiHeaders.clientPlatform], 'ios');
    expect(ApiHeaders.hasBearerToken(authed), isTrue);
  });

  test('hasBearerToken rejects malformed values', () {
    expect(ApiHeaders.hasBearerToken(const {}), isFalse);
    expect(
      ApiHeaders.hasBearerToken(const {ApiHeaders.authorization: 'Bearer '}),
      isFalse,
    );
    expect(
      ApiHeaders.hasBearerToken(const {ApiHeaders.authorization: 'Token abc'}),
      isFalse,
    );
    expect(
      ApiHeaders.hasBearerToken(const {ApiHeaders.authorization: 'Bearer   '}),
      isFalse,
    );
    expect(
      ApiHeaders.hasBearerToken(const {ApiHeaders.authorization: 'Bearer \t'}),
      isFalse,
    );
  });

  test('paged job URLs clamp unsafe pagination values', () {
    final url = ApiConstants.jobsPaged(page: 0, limit: 1000);
    expect(url, contains('page=1'));
    expect(url, contains('limit=${AppConstants.maxPageSize}'));
  });
}
