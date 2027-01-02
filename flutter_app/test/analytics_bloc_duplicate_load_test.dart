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

class _CountingRepo implements AnalyticsRepository {
  int pipelineCalls = 0;
  int timelineCalls = 0;

  @override
  Future<Either<Failure, PipelineAnalytics>> getPipelineAnalytics() async {
    pipelineCalls++;
    return Right(_pipeline(1));
  }

  @override
  Future<Either<Failure, List<TimelineEntry>>> getTimelineData() async {
    timelineCalls++;
    return const Right([]);
  }
}

void main() {
  late _CountingRepo repo;
  late AnalyticsBloc bloc;

  setUp(() {
    repo = _CountingRepo();
    bloc = AnalyticsBloc(
      GetPipelineAnalyticsUseCase(repo),
      GetTimelineDataUseCase(repo),
    );
  });

  tearDown(() => bloc.close());

  blocTest<AnalyticsBloc, AnalyticsState>(
    'LoadPipelineAnalytics is ignored while cold loading',
    seed: () => const AnalyticsLoading(),
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadPipelineAnalytics()),
    expect: () => <AnalyticsState>[],
    verify: (_) {
      expect(repo.pipelineCalls, 0);
      expect(repo.timelineCalls, 0);
    },
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'LoadTimelineData is ignored while cold loading',
    seed: () => const AnalyticsLoading(),
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => <AnalyticsState>[],
    verify: (_) {
      expect(repo.pipelineCalls, 0);
      expect(repo.timelineCalls, 0);
    },
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'RefreshAllAnalytics is ignored while cold loading',
    seed: () => const AnalyticsLoading(),
    build: () => bloc,
    act: (bloc) => bloc.add(const RefreshAllAnalytics()),
    expect: () => <AnalyticsState>[],
    verify: (_) {
      expect(repo.pipelineCalls, 0);
      expect(repo.timelineCalls, 0);
    },
  );

  blocTest<AnalyticsBloc, AnalyticsState>(
    'warm timeline load is ignored while refreshing',
    seed: () => AnalyticsLoaded(
      analytics: _pipeline(1),
      isRefreshing: true,
    ),
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadTimelineData()),
    expect: () => <AnalyticsState>[],
    verify: (_) => expect(repo.timelineCalls, 0),
  );
}
