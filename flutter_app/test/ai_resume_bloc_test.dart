import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analyses_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

ResumeAnalysis buildResumeAnalysis({String id = 'ra-1'}) => ResumeAnalysis(
      id: id,
      resumeId: 'res-1',
      resumeFileName: 'alex_cv.pdf',
      atsScore: 82,
      strengths: const ['Clear impact bullets'],
      weaknesses: const [],
      missingKeywords: const ['Kubernetes'],
      suggestions: const ['Add metrics to the backend role'],
      experienceSummary: '6 years of platform engineering',
      skillsSummary: 'Flutter, Dart, PostgreSQL',
      recruiterFeedback: 'Strong match for senior roles',
      createdAt: DateTime.utc(2026, 12, 1),
    );

void main() {
  late _MockAiRepository repository;
  late AiResumeBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = AiResumeBloc(
      AnalyzeResumeUseCase(repository),
      GetResumeAnalysisUseCase(repository),
      GetResumeAnalysesUseCase(repository),
    );
  });

  tearDown(() {
    bloc.close();
  });

  test('initial state is AiResumeInitial', () {
    expect(bloc.state, isA<AiResumeInitial>());
  });

  blocTest<AiResumeBloc, AiResumeState>(
    'AnalyzeResume loads the analysis on success',
    setUp: () {
      when(() => repository.analyzeResume('res-1'))
          .thenAnswer((_) async => Right(buildResumeAnalysis()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const AnalyzeResume('res-1')),
    expect: () => [
      isA<AiResumeAnalyzing>(),
      isA<AiResumeLoaded>()
          .having((s) => s.analysis.atsScore, 'atsScore', 82),
    ],
  );

  blocTest<AiResumeBloc, AiResumeState>(
    'AnalyzeResume maps a repository failure to an error state',
    setUp: () {
      when(() => repository.analyzeResume('res-1')).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'AI busy')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const AnalyzeResume('res-1')),
    expect: () => [
      isA<AiResumeAnalyzing>(),
      isA<AiResumeError>().having((s) => s.message, 'message', 'AI busy'),
    ],
  );

  blocTest<AiResumeBloc, AiResumeState>(
    'LoadResumeAnalyses emits the saved list',
    setUp: () {
      when(() => repository.getResumeAnalyses()).thenAnswer(
        (_) async =>
            Right([buildResumeAnalysis(), buildResumeAnalysis(id: 'ra-2')]),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadResumeAnalyses()),
    expect: () => [
      isA<AiResumeAnalyzing>(),
      isA<AiResumeAnalysesLoaded>()
          .having((s) => s.analyses.length, 'count', 2),
    ],
  );

  blocTest<AiResumeBloc, AiResumeState>(
    'LoadResumeAnalysis rejects a blank resume id without loading',
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadResumeAnalysis('   ')),
    expect: () => [
      isA<AiResumeError>()
          .having((s) => s.message, 'message', 'Resume id is required'),
    ],
    verify: (_) {
      verifyNever(() => repository.getResumeAnalysis(any()));
    },
  );
}