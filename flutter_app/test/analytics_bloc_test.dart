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

PipelineAnalytics buildPipeline({int total = 3}) => PipelineAnalytics(
      totalApplications: total,
      byStatus: const [],
      conversionRates: ConversionRates(
        appliedToInterview: 0.5,
        interviewToOffer: 0.2,
        overallSuccessRate: 0.1,
      ),
      averageDaysInPipeline: 4.5,
      topCompanies: const [],
      monthlyTrend: const [],
    );

final timelineEntry = TimelineEntry(
  week: '2026-01-05',
  count: 2,
  statuses: const {},
);

class FakeAnalyticsRepository implements AnalyticsRepository {
  Either<Failure, PipelineAnalytics> pipelineResult = Right(buildPipeline());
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

  @override
  Future<Either<Failure, void>> refreshAnalyticsData() async =>
      const Right(null);
}

void main() {
  late FakeAnalyticsRepository repository;
  late AnalyticsBloc bloc;

  setUp(() {
    repository = FakeAnalyticsRepository();
    bloc = AnalyticsBloc(
      GetPipelineAnalyticsUseCase(repository),
      GetTimelineDataUseCase(repository),
    );
  });

  tearDown(() {
    bloc.close();
  });

  test('initial state is AnalyticsInitial', () {
    expect(bloc.state, isA<AnalyticsInitial>());
  });

  blocTest<AnalyticsBloc, AnalyticsState>(
    'cold-start LoadTimelineData loads pipeline and timeline together',
    setUp: () {
      repository.timelineResult = Right([timelineEntry]);
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadTimelineData()),
    // A timeline-only dispatch must not silently discard the fetched
    // entries: the cold-start path loads the pipeline alongside it and
    // emits one complete state.
    expect: () => [
      isA<AnalyticsLoading>(),
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 3)
          .having((s) => s.timeline?.length, 'timeline length', 1),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'cold-start LoadPipelineAnalytics emits a loaded state',
    setUp: () {
      repository.pipelineResult = Right(buildPipeline(total: 5));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadPipelineAnalytics()),
    expect: () => [
      isA<AnalyticsLoading>(),
      isA<AnalyticsLoaded>()
          .having((s) => s.analytics.totalApplications, 'total', 5),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm LoadTimelineData refreshes the timeline without a loading state',
    seed: () => AnalyticsLoaded(
      analytics: buildPipeline(),
      timeline: const [],
    ),
    setUp: () {
      repository.timelineResult = Right([timelineEntry]);
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => [
      isA<AnalyticsLoaded>()
          .having((s) => s.isRefreshing, 'refreshing', true),
      isA<AnalyticsLoaded>()
          .having((s) => s.isRefreshing, 'refreshing', false)
          .having((s) => s.timeline?.length, 'timeline length', 1),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'RefreshAllAnalytics keeps the stale timeline when the timeline fails',
    seed: () => AnalyticsLoaded(
      analytics: buildPipeline(),
      timeline: [timelineEntry],
    ),
    setUp: () {
      repository.timelineResult =
          const Left(Failure.networkFailure(message: 'offline'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const RefreshAllAnalytics()),
    expect: () => [
      isA<AnalyticsLoaded>()
          .having((s) => s.isRefreshing, 'refreshing', true),
      isA<AnalyticsLoaded>()
          .having((s) => s.isRefreshing, 'refreshing', false)
          .having((s) => s.timeline?.length, 'timeline kept', 1),
    ],
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'RefreshAllAnalytics surfaces a pipeline failure on cold start',
    setUp: () {
      repository.pipelineResult =
          const Left(Failure.serverFailure(message: 'boom'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const RefreshAllAnalytics()),
    expect: () => [
      isA<AnalyticsLoading>(),
      isA<AnalyticsError>()
          .having((s) => s.userMessage, 'message', 'boom'),
    ],
  );
}