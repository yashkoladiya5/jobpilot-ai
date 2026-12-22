import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_state.dart';

void main() {
  PipelineAnalytics analytics({int total = 3}) => PipelineAnalytics(
        totalApplications: total,
        byStatus: const [],
        conversionRates: ConversionRates(
          appliedToInterview: 0,
          interviewToOffer: 0,
          overallSuccessRate: 0,
        ),
        averageDaysInPipeline: 0,
        topCompanies: const [],
        monthlyTrend: const [],
      );

  test('AnalyticsLoaded exposes timeline and emptiness helpers', () {
    final loaded = AnalyticsLoaded(
      analytics: analytics(),
      timeline: [
        TimelineEntry(week: '2024-W01', count: 2, statuses: const {'APPLIED': 2}),
      ],
    );

    expect(loaded.hasTimelineData, isTrue);
    expect(loaded.isEmpty, isFalse);
    expect(loaded.isRefreshing, isFalse);
  });

  test('AnalyticsLoaded flags empty pipelines', () {
    final loaded = AnalyticsLoaded(analytics: analytics(total: 0));

    expect(loaded.hasTimelineData, isFalse);
    expect(loaded.isEmpty, isTrue);
  });

  test('AnalyticsError supplies a fallback user message', () {
    expect(const AnalyticsError('  ').userMessage, 'Could not load analytics.');
    expect(const AnalyticsError('Boom').userMessage, 'Boom');
  });
}
