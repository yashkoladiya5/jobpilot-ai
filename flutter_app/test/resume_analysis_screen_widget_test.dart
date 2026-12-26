import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analysis_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/resume_analysis_screen.dart';

/// Minimal AiRepository: only the resume-analysis fetches matter here.
class FakeAiRepository implements AiRepository {
  Either<Failure, ResumeAnalysis>? analysisResponse;

  // When set, the load completes on this future instead, keeping the shimmer
  // state observable until the test completes it.
  Future<Either<Failure, ResumeAnalysis>>? pendingLoad;

  @override
  Future<Either<Failure, ResumeAnalysis>> analyzeResume(String resumeId) =>
      Future.value(analysisResponse ?? Right(buildAnalysis()));

  @override
  Future<Either<Failure, ResumeAnalysis>> getResumeAnalysis(String resumeId) =>
      pendingLoad ??
      Future.value(analysisResponse ?? Right(buildAnalysis()));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ResumeAnalysis buildAnalysis() => ResumeAnalysis(
      id: 'ra-1',
      resumeId: 'res-1',
      resumeFileName: 'resume.pdf',
      atsScore: 78,
      strengths: const ['Strong impact statements'],
      weaknesses: const ['Thin skills section'],
      missingKeywords: const ['Kubernetes'],
      suggestions: const ['Quantify achievements'],
      experienceSummary: '8 years platform engineering',
      skillsSummary: 'Flutter, Dart, CI/CD',
      recruiterFeedback: 'Solid but add metrics',
      createdAt: DateTime.utc(2026, 12),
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

  Future<void> pumpScreen(
    WidgetTester tester, {
    String resumeId = 'res-1',
  }) async {
    // The body is a lazy ListView; a tall viewport ensures the lower
    // sections are built so they can be found.
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<AiResumeBloc>.value(
          value: bloc,
          child: ResumeAnalysisScreen(resumeId: resumeId),
        ),
      ),
    );
    // Drive the initial load through the real event loop, then pump past the
    // transition frames. pumpAndSettle is avoided while the shimmer loops.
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

  testWidgets('shows the shimmer while the analysis loads', (tester) async {
    final completer = Completer<Either<Failure, ResumeAnalysis>>();
    repository.pendingLoad = completer.future;

    await pumpScreen(tester);

    // No content yet — the shimmer stands in for the loading state.
    expect(find.text('Strengths'), findsNothing);
    expect(find.text('ATS Score'), findsNothing);

    completer.complete(Right(buildAnalysis()));
    await drain(tester);

    expect(find.text('Strengths'), findsOne);
    expect(find.text('ATS Score'), findsOne);
  });

  testWidgets('renders the loaded analysis sections', (tester) async {
    await pumpScreen(tester);

    expect(find.text('ATS Score'), findsOne);
    expect(find.text('Strengths'), findsOne);
    expect(find.text('Strong impact statements'), findsOne);
    expect(find.text('Weaknesses'), findsOne);
    expect(find.text('Thin skills section'), findsOne);
    expect(find.text('Missing Keywords'), findsOne);
    expect(find.text('Kubernetes'), findsOne);
    expect(find.text('Suggestions'), findsOne);
    expect(find.text('Quantify achievements'), findsOne);
  });

  testWidgets('shows the error display and retries', (tester) async {
    repository.analysisResponse =
        const Left(Failure.serverFailure(message: 'analysis failed'));

    await pumpScreen(tester);

    expect(find.text('analysis failed'), findsOne);
    expect(find.text('Try Again'), findsOne);
    expect(find.text('Strengths'), findsNothing);

    repository.analysisResponse = null; // back to the success default
    await tester.tap(find.text('Try Again'));
    await drain(tester);

    expect(find.text('Strengths'), findsOne);
    expect(find.text('analysis failed'), findsNothing);
  });

  testWidgets('reports a blank resume id', (tester) async {
    await pumpScreen(tester, resumeId: '   ');

    expect(find.text('Resume id is required'), findsOne);
    expect(find.text('Try Again'), findsOne);
  });
}