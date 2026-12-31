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

class _FakeAiRepository implements AiRepository {
  Either<Failure, ResumeAnalysis> response = Right(_analysis());
  Future<Either<Failure, ResumeAnalysis>>? pendingAnalyze;

  @override
  Future<Either<Failure, ResumeAnalysis>> getResumeAnalysis(
    String resumeId,
  ) async =>
      response;

  @override
  Future<Either<Failure, ResumeAnalysis>> analyzeResume(String resumeId) =>
      pendingAnalyze ?? Future.value(response);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ResumeAnalysis _analysis({
  int atsScore = 70,
  List<String> strengths = const ['Strong impact statements'],
}) =>
    ResumeAnalysis(
      id: 'ra-1',
      resumeId: 'res-1',
      resumeFileName: 'resume.pdf',
      atsScore: atsScore,
      strengths: strengths,
      weaknesses: const ['Thin skills section'],
      missingKeywords: const ['Kubernetes'],
      suggestions: const ['Quantify achievements'],
      experienceSummary: '8 years platform engineering',
      skillsSummary: 'Flutter, Dart, CI/CD',
      recruiterFeedback: 'Solid but add metrics',
      createdAt: DateTime.utc(2026, 12),
    );

void main() {
  late _FakeAiRepository repository;
  late AiResumeBloc bloc;

  setUp(() {
    repository = _FakeAiRepository();
    bloc = AiResumeBloc(
      AnalyzeResumeUseCase(repository),
      GetResumeAnalysisUseCase(repository),
      GetResumeAnalysesUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    for (var i = 0; i < 12; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<AiResumeBloc>.value(
          value: bloc,
          child: const ResumeAnalysisScreen(resumeId: 'res-1'),
        ),
      ),
    );
    await drain(tester);
  }

  testWidgets('clamps out-of-range ATS scores and refresh reloads the result',
      (tester) async {
    repository.response = Right(_analysis(atsScore: -25));
    await pumpScreen(tester);
    await tester.pump(const Duration(seconds: 2));

    expect(tester.takeException(), isNull);
    expect(find.text('0'), findsOneWidget);
    expect(find.text('ATS Score'), findsOneWidget);

    repository.response = Right(
      _analysis(atsScore: 240, strengths: const ['Fresh strength']),
    );
    final refresh = tester
        .widget<RefreshIndicator>(find.byType(RefreshIndicator))
        .onRefresh();
    await drain(tester);
    await refresh;
    await tester.pump(const Duration(seconds: 2));

    expect(tester.takeException(), isNull);
    expect(find.text('100'), findsOneWidget);
    expect(find.text('Fresh strength'), findsOneWidget);
  });

  testWidgets('re-run keeps the old analysis visible while analyzing',
      (tester) async {
    final completer = Completer<Either<Failure, ResumeAnalysis>>();
    repository.pendingAnalyze = completer.future;
    await pumpScreen(tester);

    expect(find.text('Strong impact statements'), findsOneWidget);
    expect(find.text('Re-run analysis'), findsOneWidget);

    await tester.tap(find.text('Re-run analysis'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump();

    expect(find.text('Running AI analysis...'), findsOneWidget);
    expect(find.text('Strong impact statements'), findsOneWidget);
    expect(find.text('Re-run analysis'), findsNothing);

    completer.complete(
      Right(_analysis(strengths: const ['New strength after rerun'])),
    );
    await drain(tester);

    expect(find.text('Running AI analysis...'), findsNothing);
    expect(find.text('New strength after rerun'), findsOneWidget);
  });

  testWidgets('analyze-now action starts an analysis from the empty state',
      (tester) async {
    repository.response = const Left(
      Failure.serverFailure(message: 'initial load failed'),
    );
    await pumpScreen(tester);

    expect(find.text('Try Again'), findsOneWidget);
    repository.response = Right(_analysis());
    await tester.tap(find.text('Analyze Now').last);
    await drain(tester);

    expect(find.text('ATS Score'), findsOneWidget);
    expect(find.text('initial load failed'), findsNothing);
  });
}
