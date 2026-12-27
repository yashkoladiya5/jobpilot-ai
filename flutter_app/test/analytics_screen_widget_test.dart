import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/domain/repositories/analytics_repository.dart';
import 'package:jobpilot_ai/domain/usecases/analytics/get_pipeline_analytics_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/analytics/get_timeline_data_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/analytics/analytics_screen.dart';
import 'package:shimmer/shimmer.dart';

PipelineAnalytics buildPipeline({int total = 3}) => PipelineAnalytics(
      totalApplications: total,
      byStatus: [
        StatusCount(status: 'APPLIED', count: 2, percentage: 66.7),
        StatusCount(status: 'INTERVIEW', count: 1, percentage: 33.3),
      ],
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
  Future<Either<Failure, PipelineAnalytics>> Function()? onPipeline;
  int pipelineCalls = 0;
  int timelineCalls = 0;

  @override
  Future<Either<Failure, PipelineAnalytics>> getPipelineAnalytics() {
    pipelineCalls++;
    return onPipeline?.call() ?? Future.value(pipelineResult);
  }

  @override
  Future<Either<Failure, List<TimelineEntry>>> getTimelineData() async {
    timelineCalls++;
    return timelineResult;
  }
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

  tearDown(() => bloc.close());

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<AnalyticsBloc>.value(
          value: bloc,
          child: const AnalyticsScreen(),
        ),
      ),
    );
    // Drive the load through the real event loop, then pump past the shimmer
    // frames; the shimmer loops forever so pumpAndSettle is avoided.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('shows the shimmer while the analytics load', (tester) async {
    repository.onPipeline =
        () => Completer<Either<Failure, PipelineAnalytics>>().future;

    await pumpScreen(tester);

    expect(find.byType(Shimmer), findsWidgets);
    expect(find.text('Status Breakdown'), findsNothing);
  });

  testWidgets('renders the analytics sections when data loads', (tester) async {
    repository.timelineResult = Right([timelineEntry]);

    await pumpScreen(tester);

    expect(find.text('Status Breakdown'), findsOneWidget);
    expect(find.text('Conversion Rates'), findsOneWidget);
    expect(find.text('Weekly Activity'), findsOneWidget);
  });

  testWidgets('shows the empty call-to-action for a fresh pipeline',
      (tester) async {
    repository.pipelineResult = Right(buildPipeline(total: 0));

    await pumpScreen(tester);

    expect(find.text('No Pipeline Analytics Yet'), findsOneWidget);
    expect(find.text('Status Breakdown'), findsNothing);
  });

  testWidgets('surfaces an error and retries the analytics load',
      (tester) async {
    var failed = false;
    repository.onPipeline = () async {
      if (!failed) {
        failed = true;
        return const Left(
          Failure.serverFailure(message: 'Analytics unavailable'),
        );
      }
      return Right(buildPipeline());
    };

    await pumpScreen(tester);

    expect(find.text('Analytics unavailable'), findsOneWidget);

    await tester.tap(find.text('Try Again'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(repository.pipelineCalls, greaterThanOrEqualTo(2));
    expect(find.text('Status Breakdown'), findsOneWidget);
  });

  testWidgets('offers the timeframe filter with All Time selected',
      (tester) async {
    await pumpScreen(tester);

    expect(find.text('All Time'), findsWidgets);
    expect(find.text('30 Days'), findsOneWidget);
  });
}