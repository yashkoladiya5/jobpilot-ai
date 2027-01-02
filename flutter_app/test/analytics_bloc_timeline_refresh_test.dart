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

TimelineEntry _entry(String week) => TimelineEntry(
      week: week,
      count: 2,
      statuses: const {},
    );

class _TimelineRepo implements AnalyticsRepository {
  Either<Failure, PipelineAnalytics> pipeline = Right(_pipeline(4));
  Either<Failure, List<TimelineEntry>> timeline = const Right([]);
  int pipelineCalls = 0;
  int timelineCalls = 0;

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
  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm timeline failure clears the spinner and preserves prior timeline',
    seed: () => AnalyticsLoaded(
      analytics: _pipeline(4),
      timeline: [_entry('2026-02')],
    ),
    setUp: () {},
    build: () => _bloc(_TimelineRepo()
      ..timeline = const Left(Failure.networkFailure(message: 'offline'))),
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => [
      isA<AnalyticsLoaded>().having((s) => s.isRefreshing, 'refreshing', true),
      isA<AnalyticsLoaded>()
          .having((s) => s.isRefreshing, 'refreshing', false)
          .having((s) => s.timeline?.single.week, 'week', '2026-02'),
    ],
  );

  test('cold start with empty timeline emits loaded state without timeline',
      () async {
    final repo = _TimelineRepo()..timeline = const Right([]);
    final bloc = _bloc(repo);
    addTearDown(bloc.close);

    bloc.add(const LoadTimelineData());
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }

    expect(bloc.state, isA<AnalyticsLoaded>());
    expect(repo.timelineCalls, 1);
    expect(repo.pipelineCalls, 1);
  });

  test('cold start failure surfaces pipeline error even if timeline succeeds',
      () async {
    final repo = _TimelineRepo()
      ..pipeline = const Left(Failure.serverFailure(message: 'down'));
    final bloc = _bloc(repo);
    addTearDown(bloc.close);

    bloc.add(const LoadTimelineData());
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }

    expect(
      bloc.state,
      isA<AnalyticsError>().having((s) => s.userMessage, 'message', 'down'),
    );
  });
}
