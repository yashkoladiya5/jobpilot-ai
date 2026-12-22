import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_state.dart';

PipelineAnalytics _pipeline() => PipelineAnalytics(
      totalApplications: 3,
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

void main() {
  test('timelineEntries never returns null', () {
    final loaded = AnalyticsLoaded(analytics: _pipeline());
    expect(loaded.timelineEntries, isEmpty);
    expect(
      loaded.copyWith(timeline: [
        TimelineEntry(week: '2026-W01', count: 2, statuses: const {}),
      ]).timelineEntries,
      hasLength(1),
    );
  });

  test('isInitialLoad only matches the loading state', () {
    const AnalyticsState loading = AnalyticsLoading();
    const AnalyticsState initial = AnalyticsInitial();
    expect(loading.isInitialLoad, isTrue);
    expect(initial.isInitialLoad, isFalse);
  });

  test('error userMessage falls back for blank messages', () {
    expect(const AnalyticsError('   ').userMessage,
        'Could not load analytics.');
  });
}
