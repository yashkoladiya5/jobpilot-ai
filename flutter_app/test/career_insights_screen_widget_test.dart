import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/career_insights_screen.dart';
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
    // The body is a lazy ListView; a tall viewport ensures the lower
    // sections (skill gaps, recommendations) are built so they can be found.
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<CareerInsightsBloc>.value(
          value: bloc,
          child: const CareerInsightsScreen(),
        ),
      ),
    );
    // The mock repository resolves on the real event loop, so drive the load
    // inside runAsync (the fake-async frame loop alone never lets the bloc
    // reach a terminal state). Then pump past the 1200ms score animation.
    // pumpAndSettle is avoided because the Loading shimmer animates forever.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('renders the loaded insight content', (tester) async {
    when(() => repository.getCareerInsights())
        .thenAnswer((_) async => Right(buildInsight()));

    await pumpScreen(tester);

    // AppBar + content header both read "Career Insights" once loaded.
    expect(find.text('Career Insights'), findsWidgets);
    expect(find.text('Score Breakdown'), findsOneWidget);
    expect(find.text('Interview Readiness'), findsOneWidget);
    expect(find.text('Resume Strength'), findsOneWidget);
    expect(find.text('Job Match Quality'), findsOneWidget);
    expect(find.text('App. Success Rate'), findsOneWidget);
    // Skill gap and recommendation text surface from the entity.
    expect(find.text('Kubernetes'), findsOneWidget);
    expect(find.text('Practice system design'), findsOneWidget);
  });

  testWidgets('shows the error display when loading fails', (tester) async {
    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'AI unavailable')),
    );

    await pumpScreen(tester);

    expect(find.text('AI unavailable'), findsOneWidget);
    // The loaded content must not render on top of the error.
    expect(find.text('Score Breakdown'), findsNothing);
  });

  testWidgets('the copy action is enabled once data is loaded',
      (tester) async {
    when(() => repository.getCareerInsights())
        .thenAnswer((_) async => Right(buildInsight()));

    await pumpScreen(tester);

    final copyButton = tester.widget<IconButton>(
      find.ancestor(
        of: find.byIcon(Icons.copy_all_outlined),
        matching: find.byType(IconButton),
      ),
    );
    expect(copyButton.onPressed, isNotNull);
  });
}
