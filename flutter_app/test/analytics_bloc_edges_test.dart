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
      count: 1,
      statuses: const {},
    );

class _FakeAnalyticsRepository implements AnalyticsRepository {
  Either<Failure, PipelineAnalytics> pipelineResult = Right(_pipeline(3));
  Either<Failure, List<TimelineEntry>> timelineResult = const Right([]);
  int pipelineCalls = 0;
  int timelineCalls = 0;

  @override
  Future<Either<Failure, PipelineAnalytics>> getPipelineAnalytics() async {
    pipelineCalls++;
    return pipelineResult;
  }

  @override
  Future<Either<Failure, List<TimelineEntry>>> getTimelineData() async {
    timelineCalls++;
    return timelineResult;
  }
}

void main() {
  late _FakeAnalyticsRepository repository;
  late AnalyticsBloc bloc;

  setUp(() {
    repository = _FakeAnalyticsRepository();
    bloc = AnalyticsBloc(
      GetPipelineAnalyticsUseCase(repository),
      GetTimelineDataUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  blocTest<AnalyticsBloc, AnalyticsState>(
    'cold-start timeline failure still emits loaded pipeline metrics',
    setUp: () {
      repository.timelineResult =
          const Left(Failure.networkFailure(message: 'offline'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => [
      isA<AnalyticsLoading>(),
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 3)
          .having((s) => s.timeline, 'timeline', isNull),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'cold-start timeline failure surfaces a pipeline failure',
    setUp: () {
      repository.pipelineResult =
          const Left(Failure.serverFailure(message: 'pipeline down'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => [
      isA<AnalyticsLoading>(),
      isA<AnalyticsError>().having((s) => s.userMessage, 'message', 'pipeline down'),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm pipeline reload updates metrics without a loading state',
    seed: () => AnalyticsLoaded(analytics: _pipeline(3)),
    setUp: () {
      repository.pipelineResult = Right(_pipeline(8));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadPipelineAnalytics()),
    expect: () => [
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 8)
          .having((s) => s.isRefreshing, 'refreshing', false),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm pipeline success clears a pre-existing refresh spinner',
    seed: () => AnalyticsLoaded(
      analytics: _pipeline(3),
      isRefreshing: true,
    ),
    setUp: () {
      repository.pipelineResult = Right(_pipeline(8));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadPipelineAnalytics()),
    expect: () => [
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 8)
          .having((s) => s.isRefreshing, 'refreshing', false),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm pipeline failure clears the refresh spinner and keeps data',
    seed: () => AnalyticsLoaded(
      analytics: _pipeline(3),
      isRefreshing: true,
    ),
    setUp: () {
      repository.pipelineResult =
          const Left(Failure.serverFailure(message: 'stale'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadPipelineAnalytics()),
    expect: () => [
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 3)
          .having((s) => s.isRefreshing, 'refreshing', false),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'RefreshAllAnalytics cold start loads both datasets',
    setUp: () {
      repository.pipelineResult = Right(_pipeline(6));
      repository.timelineResult = Right([_entry('2026-03-02')]);
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const RefreshAllAnalytics()),
    expect: () => [
      isA<AnalyticsLoading>(),
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 6)
          .having((s) => s.timeline?.single.week, 'week', '2026-03-02')
          .having((s) => s.isRefreshing, 'refreshing', false),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'RefreshAllAnalytics ignores duplicate refreshes while in flight',
    seed: () => AnalyticsLoaded(
      analytics: _pipeline(3),
      isRefreshing: true,
    ),
    build: () => bloc,
    act: (bloc) => bloc.add(const RefreshAllAnalytics()),
    expect: () => <AnalyticsState>[],
    verify: (_) {
      expect(repository.pipelineCalls, 0);
      expect(repository.timelineCalls, 0);
    },
  );

  test('isBusy is true only during initial loading', () {
    expect(bloc.isBusy, isFalse);
  });
}
