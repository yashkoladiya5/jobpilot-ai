import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart'
    hide StatusCount;
import 'package:jobpilot_ai/domain/entities/resume.dart';

void main() {
  group('JobApplication derived getters', () {
    JobApplication build({
      String? location,
      String? jobUrl,
      ApplicationStatus status = ApplicationStatus.applied,
      DateTime? appliedDate,
    }) =>
        JobApplication(
          id: '1',
          companyName: 'Acme',
          role: 'Engineer',
          status: status,
          location: location,
          jobUrl: jobUrl,
          appliedDate: appliedDate ?? DateTime.now(),
        );

    test('displayLocation falls back to a placeholder', () {
      expect(build(location: '  Berlin ').displayLocation, 'Berlin');
      expect(build(location: '   ').displayLocation, 'Location not specified');
    });

    test('hasJobUrl ignores blank values and isClosed covers terminal stages', () {
      expect(build(jobUrl: 'https://x.dev/job').hasJobUrl, isTrue);
      expect(build(jobUrl: '  ').hasJobUrl, isFalse);
      expect(build(jobUrl: 'https://me:pw@x.dev/job').hasJobUrl, isFalse);
      expect(build(jobUrl: 'https://x.dev/job path').hasJobUrl, isFalse);
      expect(build(status: ApplicationStatus.rejected).isClosed, isTrue);
      expect(build(status: ApplicationStatus.withdrawn).isClosed, isTrue);
      expect(build(status: ApplicationStatus.offer).isClosed, isFalse);
    });

    test('daysSinceApplied never goes negative for future dates', () {
      final future = DateTime.now().add(const Duration(days: 3));
      expect(build(appliedDate: future).daysSinceApplied, 0);
    });
  });

  group('Resume derived getters', () {
    Resume build(String fileName, {int? size, bool? primary}) => Resume(
          id: 'r1',
          userId: 'u1',
          fileName: fileName,
          filePath: '/tmp/$fileName',
          fileSize: size,
          isPrimary: primary,
        );

    test('fileExtension handles trailing dots and missing extensions', () {
      expect(build('cv.PDF').fileExtension, 'pdf');
      expect(build('resume').fileExtension, '');
      expect(build('archive.').fileExtension, '');
    });

    test('txt uploads are supported and reflected in AI readiness', () {
      expect(build('notes.txt').isSupportedType, isTrue);
      expect(build('notes.txt', primary: true).isAiReady, isTrue);
      expect(build('malware.exe', primary: true).isAiReady, isFalse);
    });

    test('typeAndSizeLabel omits unknown sizes', () {
      expect(build('cv.pdf').typeAndSizeLabel, 'PDF');
      expect(build('cv.pdf', size: 2048).typeAndSizeLabel, 'PDF · 2.0 KB');
    });
  });

  group('Analytics derived metrics', () {
    test('DashboardStats computes active applications and interview rate', () {
      const stats = DashboardStats(
        totalApplications: 10,
        byStatus: [
          StatusCount(status: 'INTERVIEW', count: 2),
          StatusCount(status: 'REJECTED', count: 3),
          StatusCount(status: 'WITHDRAWN', count: 1),
        ],
        recentApplications: [],
        recentActivity: 1,
        resumeCount: 1,
      );

      expect(stats.activeApplications, 6);
      expect(stats.interviewRate, closeTo(20, 0.001));
      expect(stats.hasRecentActivity, isTrue);
    });

    test('PipelineAnalytics exposes formatted labels without data', () {
      final analytics = PipelineAnalytics(
        totalApplications: 0,
        byStatus: const [],
        conversionRates: ConversionRates(
          appliedToInterview: 0,
          interviewToOffer: 0,
          overallSuccessRate: 12.345,
        ),
        averageDaysInPipeline: 4.25,
        topCompanies: const [],
        monthlyTrend: const [],
      );

      expect(analytics.hasData, isFalse);
      expect(analytics.averageDaysLabel, '4.3 days');
      expect(analytics.successRateLabel, '12.3%');
    });

    test('PipelineAnalytics labels fall back for non-finite values', () {
      final analytics = PipelineAnalytics(
        totalApplications: 0,
        byStatus: const [],
        conversionRates: ConversionRates(
          appliedToInterview: 0,
          interviewToOffer: 0,
          overallSuccessRate: double.nan,
        ),
        averageDaysInPipeline: double.infinity,
        topCompanies: const [],
        monthlyTrend: const [],
      );

      expect(analytics.averageDaysLabel, '0.0 days');
      expect(analytics.successRateLabel, '0.0%');
    });
  });

  group('CareerInsight and CoverLetter helpers', () {
    CareerInsight insight(List<String> gaps) => CareerInsight(
          careerScore: 90,
          interviewReadiness: 80,
          resumeStrength: 70,
          jobMatchQuality: 60,
          applicationSuccessRate: 50,
          skillGaps: gaps,
          recommendations: const [],
          history: const [],
        );

    test('overallBand and topSkillGaps summarize health', () {
      final sample = insight(['Docker', 'Kubernetes', 'SQL', 'Go']);

      expect(sample.overallHealth, 70);
      expect(sample.overallBand, 'Strong');
      expect(sample.topSkillGaps(2), ['Docker', 'Kubernetes']);
      expect(sample.topSkillGaps(0), isEmpty);
    });

    test('CoverLetter derived states and reading time', () {
      final letter = CoverLetter(
        id: 'cl1',
        resumeId: 'r1',
        resumeFileName: 'cv.pdf',
        jobId: 'j1',
        jobDescription: 'desc',
        tone: 'professional',
        coverLetterText: List.filled(250, 'word').join(' '),
        status: 'PENDING',
        createdAt: DateTime(2024),
      );

      expect(letter.isReady, isFalse);
      expect(letter.isPending, isTrue);
      expect(letter.hasJobLink, isTrue);
      expect(letter.wordCount, 250);
      expect(letter.readingTimeMinutes, 2);
    });
  });
}
