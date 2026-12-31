import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/career_insights_screen.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CareerInsight _insight({
  double careerScore = 82,
  double interviewReadiness = 75,
  double resumeStrength = 90,
  double jobMatchQuality = 85,
  double applicationSuccessRate = 60,
  List<String> skillGaps = const ['Kubernetes'],
  List<String> recommendations = const ['Practice system design'],
  List<CareerHistoryPoint> history = const [],
}) =>
    CareerInsight(
      careerScore: careerScore,
      interviewReadiness: interviewReadiness,
      resumeStrength: resumeStrength,
      jobMatchQuality: jobMatchQuality,
      applicationSuccessRate: applicationSuccessRate,
      skillGaps: skillGaps,
      recommendations: recommendations,
      history: history,
    );

void main() {
  late _MockAiRepository repository;
  late CareerInsightsBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = CareerInsightsBloc(GetCareerInsightsUseCase(repository));
  });

  tearDown(() => bloc.close());

  Future<void> settle(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 3600);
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
    await settle(tester);
  }

  testWidgets('clamps out-of-range and non-finite scores without throwing',
      (tester) async {
    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => Right(
        _insight(
          careerScore: 150,
          interviewReadiness: -20,
          resumeStrength: double.infinity,
          jobMatchQuality: double.nan,
          applicationSuccessRate: 120,
        ),
      ),
    );

    await pumpScreen(tester);
    // Let the score tween finish so the displayed percentage reaches 100.
    await tester.pump(const Duration(seconds: 2));

    expect(tester.takeException(), isNull);
    expect(find.text('Score Breakdown'), findsOneWidget);
    // Career score clamps to 100; invalid values collapse to 0.
    expect(find.text('100'), findsWidgets);
    expect(find.text('0'), findsWidgets);
  });

  testWidgets('renders a single history point inside the history dialog',
      (tester) async {
    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => Right(
        _insight(
          history: [
            CareerHistoryPoint(
              date: DateTime.utc(2026),
              score: 70,
              label: 'W1',
            ),
          ],
        ),
      ),
    );

    await pumpScreen(tester);

    expect(find.text('View History'), findsOneWidget);
    await tester.tap(find.text('View History'));
    await tester.pumpAndSettle();

    expect(find.text('Career Progress'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('copies the full insight summary including gaps and recommendations',
      (tester) async {
    String? copiedText;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copiedText =
            (call.arguments as Map<String, dynamic>)['text'] as String?;
      }
      return null;
    });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => Right(
        _insight(
          careerScore: 140,
          skillGaps: const ['Kubernetes', 'SQL'],
          recommendations: const ['Practice system design', 'Tailor resume'],
        ),
      ),
    );

    await pumpScreen(tester);

    await tester.tap(find.byIcon(Icons.copy_all_outlined));
    await tester.pump();

    expect(find.text('Insights copied to clipboard'), findsOneWidget);
    expect(copiedText, contains('Career score: 100/100'));
    expect(copiedText, contains('Skill gaps:'));
    expect(copiedText, contains('• Kubernetes'));
    expect(copiedText, contains('Recommendations:'));
    expect(copiedText, contains('1. Practice system design'));
  });

  testWidgets('refresh reloads the insight from the repository',
      (tester) async {
    var calls = 0;
    when(() => repository.getCareerInsights()).thenAnswer((_) async {
      calls++;
      return Right(
        _insight(skillGaps: calls == 1 ? const ['Kubernetes'] : const ['SQL']),
      );
    });

    await pumpScreen(tester);
    expect(find.text('Kubernetes'), findsOneWidget);

    await tester.tap(find.byTooltip('Refresh insights'));
    await settle(tester);
    await tester.pump(const Duration(seconds: 2));

    expect(calls, 2);
    expect(find.text('SQL'), findsOneWidget);
    expect(find.text('Kubernetes'), findsNothing);
  });

  testWidgets('recommendation taps route to the matching AI destination',
      (tester) async {
    tester.view.physicalSize = const Size(900, 3600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => Right(
        _insight(recommendations: const ['Update your resume', 'General tip']),
      ),
    );

    final router = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => const CareerInsightsScreen(),
        ),
        GoRoute(
          path: '/ai',
          name: 'aiHub',
          builder: (context, state) => const Scaffold(body: Text('AI hub page')),
        ),
        GoRoute(
          path: '/ai/resume/analyses',
          name: 'resumeAnalyses',
          builder: (context, state) =>
              const Scaffold(body: Text('Resume analyses page')),
        ),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<CareerInsightsBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await settle(tester);

    await tester.tap(find.text('Update your resume'));
    await tester.pumpAndSettle();
    expect(find.text('Resume analyses page'), findsOneWidget);
  });

  testWidgets('unknown recommendation falls back to the AI hub',
      (tester) async {
    tester.view.physicalSize = const Size(900, 3600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    when(() => repository.getCareerInsights()).thenAnswer(
      (_) async => Right(_insight(recommendations: const ['General tip'])),
    );

    final router = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => const CareerInsightsScreen(),
        ),
        GoRoute(
          path: '/ai',
          name: 'aiHub',
          builder: (context, state) => const Scaffold(body: Text('AI hub page')),
        ),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<CareerInsightsBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await settle(tester);

    await tester.tap(find.text('General tip'));
    await tester.pumpAndSettle();
    expect(find.text('AI hub page'), findsOneWidget);
  });

  testWidgets('error retry re-requests insights', (tester) async {
    var calls = 0;
    when(() => repository.getCareerInsights()).thenAnswer((_) async {
      calls++;
      if (calls == 1) {
        return const Left(Failure.serverFailure(message: 'AI offline'));
      }
      return Right(_insight());
    });

    await pumpScreen(tester);
    expect(find.text('AI offline'), findsOneWidget);

    await tester.tap(find.text('Try Again'));
    await settle(tester);
    await tester.pump(const Duration(seconds: 2));

    expect(calls, 2);
    expect(find.text('Score Breakdown'), findsOneWidget);
  });
}
