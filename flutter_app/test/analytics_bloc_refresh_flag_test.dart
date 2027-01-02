import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/domain/repositories/analytics_repository.dart';
import 'package:jobpilot_ai/domain/usecases/analytics/get_pipeline_analytics_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/analytics/get_timeline_data_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_event.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_state.dart';

PipelineAnalytics _pipeline(int total) => PipelineAnalytics(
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

class _SpyRepo implements AnalyticsRepository {
  int pipelineCalls = 0;
  int timelineCalls = 0;
  Either<Failure, PipelineAnalytics> pipeline = Right(_pipeline(1));
  Either<Failure, List<TimelineEntry>> timeline = const Right([]);

  @override
  Future<Either<Failure, PipelineAnalytics>> getPipelineAnalytics() async {
    pipelineCalls++;
    return pipeline;
  }

  @override
  Future<Either<Failure, List<TimelineEntry>>> getTimelineData() async {
    timelineCalls++;
    return timeline;
  }
}

AnalyticsBloc _bloc(AnalyticsRepository repo) => AnalyticsBloc(
      GetPipelineAnalyticsUseCase(repo),
      GetTimelineDataUseCase(repo),
    );

void main() {
  test('warm pipeline success clears the refreshing flag', () async {
    final repo = _SpyRepo()..pipeline = Right(_pipeline(9));
    final bloc = _bloc(repo);
    addTearDown(bloc.close);
    bloc.emit(AnalyticsLoaded(analytics: _pipeline(2), isRefreshing: true));

    bloc.add(const LoadPipelineAnalytics());
    await Future<void>.delayed(Duration.zero);
    await Future<void>.delayed(Duration.zero);

    final state = bloc.state as AnalyticsLoaded;
    expect(state.analytics.totalApplications, 9);
    expect(state.isRefreshing, isFalse);
  });

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm timeline success also clears the refreshing flag',
    seed: () => AnalyticsLoaded(analytics: _pipeline(2)),
    build: () => _bloc(_SpyRepo()
      ..timeline = Right([
        TimelineEntry(week: '2026-01', count: 2, statuses: const {}),
      ])),
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => [
      isA<AnalyticsLoaded>().having((s) => s.isRefreshing, 'refreshing', true),
      isA<AnalyticsLoaded>()
          .having((s) => s.isRefreshing, 'refreshing', false)
          .having((s) => s.timeline?.single.week, 'week', '2026-01'),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm pipeline success keeps the existing timeline',
    seed: () => AnalyticsLoaded(
      analytics: _pipeline(2),
      timeline: [
        TimelineEntry(week: '2026-01', count: 1, statuses: const {}),
      ],
    ),
    setUp: () {},
    build: () => _bloc(_SpyRepo()..pipeline = Right(_pipeline(7))),
    act: (bloc) => bloc.add(const LoadPipelineAnalytics()),
    expect: () => [
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 7)
          .having((s) => s.timeline?.single.week, 'week', '2026-01'),
    ],
  );
}
