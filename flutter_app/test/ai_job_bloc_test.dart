import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

JobAnalysis buildAnalysis({String id = 'ja-1'}) => JobAnalysis(
      id: id,
      description: 'We are hiring a senior Flutter engineer.',
      analyzedAt: DateTime.utc(2026, 12, 1),
      requiredSkills: const ['Flutter'],
      preferredSkills: const [],
      experienceRequired: '5+ years',
      missingSkills: const [],
      matchScore: 0.8,
      recommendations: const [],
    );

// Long enough to clear the bloc's 30-character minimum.
const longDescription =
    'We are hiring a senior Flutter engineer to join our platform team and '
    'build delightful cross-platform experiences for millions of users.';

void main() {
  late _MockAiRepository repository;
  late AiJobBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = AiJobBloc(
      AnalyzeJobUseCase(repository),
      GetJobAnalysisUseCase(repository),
      GetJobAnalysesUseCase(repository),
    );
  });

  tearDown(() {
    bloc.close();
  });

  test('initial state is AiJobInitial', () {
    expect(bloc.state, isA<AiJobInitial>());
  });

  blocTest<AiJobBloc, AiJobState>(
    'AnalyzeJobDescription rejects a description shorter than the minimum',
    build: () => bloc,
    act: (bloc) => bloc.add(const AnalyzeJobDescription('too short')),
    expect: () => [
      isA<AiJobError>().having(
        (s) => s.message,
        'message',
        'Job description looks too short. Paste the full description first.',
      ),
    ],
    verify: (_) {
      verifyNever(() => repository.analyzeJobDescription(any()));
    },
  );

  blocTest<AiJobBloc, AiJobState>(
    'AnalyzeJobDescription loads the analysis on success',
    setUp: () {
      when(() => repository.analyzeJobDescription(any()))
          .thenAnswer((_) async => Right(buildAnalysis()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const AnalyzeJobDescription(longDescription)),
    expect: () => [
      isA<AiJobAnalyzing>(),
      isA<AiJobLoaded>().having((s) => s.analysis.id, 'id', 'ja-1'),
    ],
  );

  blocTest<AiJobBloc, AiJobState>(
    'LoadJobAnalyses emits the saved list',
    setUp: () {
      when(() => repository.getJobAnalyses()).thenAnswer(
        (_) async => Right([buildAnalysis(), buildAnalysis(id: 'ja-2')]),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobAnalyses()),
    expect: () => [
      isA<AiJobAnalyzing>(),
      isA<AiJobAnalysesLoaded>()
          .having((s) => s.analyses.length, 'count', 2),
    ],
  );

  blocTest<AiJobBloc, AiJobState>(
    'LoadJobAnalysis maps a failure to an error state',
    setUp: () {
      when(() => repository.getJobAnalysis('ja-1')).thenAnswer(
        (_) async =>
            const Left(Failure.networkFailure(message: 'offline')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobAnalysis('ja-1')),
    expect: () => [
      isA<AiJobAnalyzing>(),
      isA<AiJobError>().having((s) => s.message, 'message', 'offline'),
    ],
  );
}