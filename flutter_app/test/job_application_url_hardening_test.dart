import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

JobApplication _job({
  String? jobUrl,
  ApplicationStatus status = ApplicationStatus.applied,
}) =>
    JobApplication(
      id: 'j1',
      companyName: 'Acme',
      role: 'Engineer',
      status: status,
      appliedDate: DateTime.utc(2026),
      jobUrl: jobUrl,
    );

void main() {
  group('JobApplication.hasJobUrl hardening', () {
    test('rejects credentials and whitespace/control characters', () {
      for (final url in [
        'https://user:pass@example.com/job',
        'https://user@example.com/job',
        'https://exa mple.com/job',
        'https://example.com/jo\tb',
        'https://example.com/job\u0000',
        'https://example.com/job\nnext',
      ]) {
        expect(_job(jobUrl: url).hasJobUrl, isFalse, reason: url);
      }
    });

    test('accepts normal HTTP(S) URLs and trims surrounding whitespace', () {
      expect(_job(jobUrl: '  https://example.com/job  ').hasJobUrl, isTrue);
      expect(_job(jobUrl: 'http://example.com').hasJobUrl, isTrue);
      expect(_job(jobUrl: 'https://example.com:8443/a/b?c=1#d').hasJobUrl, isTrue);
    });

    test('rejects unsupported schemes and relative URLs', () {
      for (final url in [
        'ftp://example.com/job',
        'javascript:alert(1)',
        '//example.com/job',
        '/jobs/1',
        'example.com/job',
      ]) {
        expect(_job(jobUrl: url).hasJobUrl, isFalse, reason: url);
      }
    });
  });
}
