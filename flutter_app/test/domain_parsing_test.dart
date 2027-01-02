import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

void main() {
  group('ApplicationStatus parsing', () {
    test('tryParse normalizes case and whitespace', () {
      expect(ApplicationStatus.tryParse(' interview '), ApplicationStatus.interview);
      expect(ApplicationStatus.tryParse('OFFER'), ApplicationStatus.offer);
      expect(ApplicationStatus.tryParse(''), isNull);
      expect(ApplicationStatus.tryParse(null), isNull);
    });

    test('fromJson keeps the safe saved fallback', () {
      expect(ApplicationStatus.fromJson('unknown'), ApplicationStatus.saved);
    });
  });

  group('JobApplication url safety', () {
    JobApplication build(String? url) => JobApplication(
          id: 'j1',
          companyName: 'Acme',
          role: 'Engineer',
          jobUrl: url,
          status: ApplicationStatus.saved,
          appliedDate: DateTime(2025),
        );

    test('only http(s) links count as openable', () {
      expect(build('https://example.com/job').hasJobUrl, isTrue);
      expect(build('http://example.com/job').hasJobUrl, isTrue);
      expect(build('javascript:alert(1)').hasJobUrl, isFalse);
      expect(build('file:///etc/passwd').hasJobUrl, isFalse);
      expect(build('https://user:pass@example.com/job').hasJobUrl, isFalse);
      expect(build('https://exa mple.com/job').hasJobUrl, isFalse);
      expect(build('https://example.com/job\n').hasJobUrl, isTrue);
      expect(build('https://example.com/jo\tb').hasJobUrl, isFalse);
      expect(build(null).hasJobUrl, isFalse);
    });

    test('company initials handle unicode and blanks', () {
      expect(build(null).companyInitials, 'A');
      expect(
        JobApplication(
          id: 'j2',
          companyName: '   ',
          role: 'x',
          status: ApplicationStatus.saved,
          appliedDate: DateTime(2025),
        ).companyInitials,
        '?',
      );
    });
  });

  group('DashboardStats active pipeline', () {
    test('offers are excluded from active applications', () {
      const stats = DashboardStats(
        totalApplications: 10,
        byStatus: [
          StatusCount(status: 'OFFER', count: 2),
          StatusCount(status: 'REJECTED', count: 1),
          StatusCount(status: 'WITHDRAWN', count: 1),
        ],
        recentApplications: [],
        recentActivity: 0,
        resumeCount: 1,
      );
      expect(stats.activeApplications, 6);
      expect(stats.interviewRate, 0);
    });
  });

  group('CareerInsight normalization', () {
    test('drops non-string, blank, and duplicate list entries', () {
      final insight = CareerInsight.fromJson({
        'careerScore': 80,
        'interviewReadiness': 70,
        'resumeStrength': 60,
        'jobMatchQuality': 50,
        'applicationSuccessRate': 40,
        'skillGaps': ['Docker', ' docker ', '', 42, 'SQL'],
        'recommendations': null,
        'weeklyProgress': null,
      });

      expect(insight.skillGaps, ['Docker', 'SQL']);
      expect(insight.recommendations, isEmpty);
      expect(insight.overallHealth, 60);
    });

    test('clamps out-of-range scores when computing health', () {
      final insight = CareerInsight.fromJson({
        'careerScore': 300,
        'interviewReadiness': -50,
        'resumeStrength': 100,
        'jobMatchQuality': 100,
        'applicationSuccessRate': 100,
      });

      expect(insight.overallHealth, inInclusiveRange(0, 100));
    });
  });
}
