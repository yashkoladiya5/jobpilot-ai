import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analyses_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/resume_analyses_screen.dart';

/// Minimal AiRepository: only getResumeAnalyses matters for this list screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, List<ResumeAnalysis>>? getResumeAnalysesResult;

  @override
  Future<Either<Failure, List<ResumeAnalysis>>> getResumeAnalyses() async =>
      getResumeAnalysesResult ?? const Right([]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ResumeAnalysis buildResumeAnalysis() => ResumeAnalysis(
      id: 'ra-1',
      resumeId: 'res-1',
      resumeFileName: 'alex_cv.pdf',
      atsScore: 82,
      strengths: const ['Clear impact bullets'],
      weaknesses: const [],
      missingKeywords: const [],
      suggestions: const [],
      experienceSummary: '6 years of platform engineering',
      skillsSummary: 'Flutter, Dart, PostgreSQL',
      recruiterFeedback: 'Strong match for senior roles',
      createdAt: DateTime.utc(2026, 12, 1),
    );

void main() {
  late FakeAiRepository repository;
  late AiResumeBloc bloc;

  setUp(() {
    repository = FakeAiRepository();
    bloc = AiResumeBloc(
      AnalyzeResumeUseCase(repository),
      GetResumeAnalysisUseCase(repository),
      GetResumeAnalysesUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> pumpScreen(WidgetTester tester) async {
    // Tall viewport so the whole lazy list builds.
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<AiResumeBloc>.value(
          value: bloc,
          child: const ResumeAnalysesScreen(),
        ),
      ),
    );
    // Drive the load through the real event loop, then pump past the shimmer
    // frames. pumpAndSettle is avoided: the loading shimmer loops forever.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('renders the loaded resume analyses list', (tester) async {
    repository.getResumeAnalysesResult = Right([buildResumeAnalysis()]);

    await pumpScreen(tester);

    expect(find.text('alex_cv.pdf'), findsWidgets);
    expect(find.text('82'), findsWidgets);
    expect(find.text('1 strengths, 0 weaknesses'), findsOneWidget);
  });

  testWidgets('shows the error display when loading fails', (tester) async {
    repository.getResumeAnalysesResult = const Left(
      Failure.serverFailure(message: 'AI unavailable'),
    );

    await pumpScreen(tester);

    expect(find.text('AI unavailable'), findsOneWidget);
  });

  testWidgets('shows the empty state when there are no analyses',
      (tester) async {
    repository.getResumeAnalysesResult = const Right([]);

    await pumpScreen(tester);

    expect(find.text('No resume analyses yet'), findsOneWidget);
  });
}
