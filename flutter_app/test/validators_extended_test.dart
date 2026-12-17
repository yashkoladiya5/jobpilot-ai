import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  test('email rejects consecutive dots and oversized local parts', () {
    expect(Validators.email('a..b@example.com'), isNotNull);
    expect(Validators.email('${'a' * 65}@example.com'), isNotNull);
    expect(Validators.email('ada@example.com'), isNull);
  });

  test('url rejects credentials, missing domains, and non-http schemes', () {
    expect(Validators.url('ftp://example.com'), isNotNull);
    expect(Validators.url('https://user:pass@example.com'), isNotNull);
    expect(Validators.url('https://localhost'), isNotNull);
    expect(Validators.url('https://example.com/jobs'), isNull);
    expect(Validators.url('http://example.com', requireHttps: true), isNotNull);
  });

  test('salaryRange flags inverted bounds and oversized input', () {
    expect(Validators.salaryRange('120k - 80k'), isNotNull);
    expect(Validators.salaryRange('80k - 120k'), isNull);
    expect(Validators.salaryRange('x' * 101), isNotNull);
  });

  test('number rejects non-finite values', () {
    expect(Validators.number('NaN'), isNotNull);
    expect(Validators.number('Infinity'), isNotNull);
    expect(Validators.number('-Infinity'), isNotNull);
    expect(Validators.number('42.5'), isNull);
  });

  test('multilineText rejects control characters and long notes', () {
    expect(Validators.multilineText('ok\u0001bad'), isNotNull);
    expect(Validators.multilineText('x' * 2001), isNotNull);
    expect(Validators.multilineText('A normal note'), isNull);
  });
}
