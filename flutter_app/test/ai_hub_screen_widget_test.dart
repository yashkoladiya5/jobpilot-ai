import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/pages/ai/ai_hub_screen.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CareerInsight buildInsight() => CareerInsight(
      careerScore: 82,
      interviewReadiness: 75,
      resumeStrength: 90,
      jobMatchQuality: 85,
      applicationSuccessRate: 60,
      skillGaps: const ['Kubernetes'],
      recommendations: const ['Practice system design'],
      history: const [],
    );

void main() {
  late _MockAiRepository repository;
  late CareerInsightsBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = CareerInsightsBloc(GetCareerInsightsUseCase(repository));
  });

  tearDown(() => bloc.close());

  Future<void> pumpScreen(WidgetTester tester) async {
    // The hub is a lazy CustomScrollView; a tall viewport ensures the lower
    // action sections are built so they can be found.
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<CareerInsightsBloc>.value(
          value: bloc,
          child: const AiHubScreen(),
        ),
      ),
    );
    // The mock repository resolves on the real event loop, so drive the load
    // inside runAsync. pumpAndSettle is avoided while the shimmer animates
    // forever.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  // Blocs created in setUp deliver state notifications on the real event
  // loop, so tap-driven reloads need a runAsync drain before the UI settles.
  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
  }

  testWidgets('shows shimmer placeholders while insights load', (tester) async {
    // A future that never completes keeps the bloc in the loading state.
    when(() => repository.getCareerInsights())
        .thenAnswer((_) => Completer<Either<Failure, CareerInsight>>().future);

    await pumpScreen(tester);

    expect(find.text('Career Command Center'), findsOne);
    for (final label in [
      'Resume Health',
      'ATS Score',
      'Job Match Quality',
      'Interview Readiness',
      'Career Score',
    ]) {
      expect(find.text(label), findsOne, reason: 'missing $label');
    }
    // No score values yet — the cards are still shimmering.
    expect(find.text('82'), findsNothing);
    expect(find.text('90'), findsNothing);
  });

  testWidgets('renders the loaded scores and action sections', (tester) async {
    when(() => repository.getCareerInsights())
        .thenAnswer((_) async => Right(buildInsight()));

    await pumpScreen(tester);

    expect(find.text('Your overall career score: 82'), findsOne);
    // One card per metric, each showing its rounded score.
    expect(find.text('90'), findsOne); // Resume Health
    expect(find.text('60'), findsOne); // ATS Score
    expect(find.text('85'), findsOne); // Job Match Quality
    expect(find.text('75'), findsOne); // Interview Readiness
    expect(find.text('82'), findsOne); // Career Score

    expect(find.text('Recommended Actions'), findsOne);
    expect(find.text('Analyze your resume'), findsOne);
    expect(find.text('Match a job description'), findsOne);
    expect(find.text('Start interview prep'), findsOne);
    expect(find.text('View career insights'), findsOne);
    expect(find.text('Generate cover letter'), findsOne);
    expect(find.text('Pipeline analytics'), findsOne);

    expect(find.text('Quick Actions'), findsOne);
    expect(find.text('Analyze Resume'), findsOne);
    expect(find.text('Analyze Job'), findsOne);
    expect(find.text('Start Interview'), findsOne);
    expect(find.text('View Insights'), findsOne);
    expect(find.text('Cover Letter'), findsOne);
    expect(find.text('Analytics'), findsOne);
  });

  testWidgets('shows the error banner and retries', (tester) async {
    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'insights failed')),
    );

    await pumpScreen(tester);

    expect(find.text('insights failed'), findsOne);
    expect(find.text('Retry'), findsOne);
    // The error state must not fake loaded scores.
    expect(find.text('82'), findsNothing);

    when(() => repository.getCareerInsights())
        .thenAnswer((_) async => Right(buildInsight()));
    await tester.tap(find.text('Retry'));
    await drain(tester);

    expect(find.text('Your overall career score: 82'), findsOne);
    expect(find.text('insights failed'), findsNothing);
  });

  testWidgets('does not reload insights when the tab is revisited',
      (tester) async {
    when(() => repository.getCareerInsights())
        .thenAnswer((_) async => Right(buildInsight()));

    // Pre-load the bloc the way a first visit would leave it.
    bloc.add(const LoadCareerInsights());
    await drain(tester);
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    verify(() => repository.getCareerInsights()).called(1);

    // Revisiting with a loaded state must not clobber it with a fresh load.
    await pumpScreen(tester);

    verifyNoMoreInteractions(repository);
    expect(find.text('Your overall career score: 82'), findsOne);
  });
}