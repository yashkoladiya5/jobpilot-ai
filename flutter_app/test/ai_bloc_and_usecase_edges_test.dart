import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/match_resume_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/submit_answer_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

JobAnalysis _analysis() => JobAnalysis(
      id: 'ja-1',
      description: 'A role',
      analyzedAt: DateTime.utc(2026),
      requiredSkills: const [],
      preferredSkills: const [],
      experienceRequired: '',
      missingSkills: const [],
      matchScore: 50,
      recommendations: const [],
    );

void main() {
  late _MockAiRepository repository;

  setUp(() {
    repository = _MockAiRepository();
  });

  group('SubmitAnswerUseCase', () {
    test('rejects blank ids and short or oversized answers', () async {
      final useCase = SubmitAnswerUseCase(repository);

      expect(await useCase('  ', 'a long enough answer'), isA<Left>());
      expect(await useCase('q-1', 'short'), isA<Left>());
      expect(await useCase('q-1', 'x' * 5001), isA<Left>());

      verifyNever(() => repository.submitAnswer(any(), any()));
    });

    test('accepts answers at both length boundaries after trimming', () async {
      when(() => repository.submitAnswer(any(), any())).thenAnswer(
        (_) async => const Right({'ok': true}),
      );
      final useCase = SubmitAnswerUseCase(repository);

      expect(await useCase(' q-1 ', 'x' * 10), isA<Right>());
      expect(await useCase(' q-1 ', '  ${'x' * 5000}  '), isA<Right>());
      verify(() => repository.submitAnswer('q-1', 'x' * 10)).called(1);
      verify(() => repository.submitAnswer('q-1', 'x' * 5000)).called(1);
    });
  });

  group('AiJobBloc edge guards', () {
    late AiJobBloc bloc;

    setUp(() {
      bloc = AiJobBloc(
        AnalyzeJobUseCase(repository),
        GetJobAnalysisUseCase(repository),
        GetJobAnalysesUseCase(repository),
      );
    });

    tearDown(() => bloc.close());

    blocTest<AiJobBloc, AiJobState>(
      'rejects blank and oversized descriptions without calling the API',
      build: () => bloc,
      act: (bloc) {
        bloc.add(const AnalyzeJobDescription('   '));
        bloc.add(AnalyzeJobDescription('x' * 50001));
      },
      expect: () => [
        isA<AiJobError>().having(
          (s) => s.message,
          'message',
          'Paste a job description before analyzing',
        ),
        isA<AiJobError>().having(
          (s) => s.message,
          'message',
          'Job description is too long. Trim it below 50,000 characters.',
        ),
      ],
      verify: (_) {
        verifyNever(() => repository.analyzeJobDescription(any()));
      },
    );

    blocTest<AiJobBloc, AiJobState>(
      'LoadJobAnalysis rejects a blank analysis id',
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadJobAnalysis('  ')),
      expect: () => [
        isA<AiJobError>().having(
          (s) => s.message,
          'message',
          'Analysis id is required',
        ),
      ],
    );

    blocTest<AiJobBloc, AiJobState>(
      'LoadAllJobAnalyses shares the list loader',
      setUp: () {
        when(() => repository.getJobAnalyses())
            .thenAnswer((_) async => Right([_analysis()]));
      },
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadAllJobAnalyses()),
      expect: () => [
        isA<AiJobAnalyzing>(),
        isA<AiJobAnalysesLoaded>()
            .having((s) => s.count, 'count', 1)
            .having((s) => s.isEmpty, 'isEmpty', isFalse),
      ],
    );
  });

  group('AiMatchBloc validation edges', () {
    late AiMatchBloc bloc;

    setUp(() {
      bloc = AiMatchBloc(MatchResumeJobUseCase(repository));
    });

    tearDown(() => bloc.close());

    blocTest<AiMatchBloc, AiMatchState>(
      'rejects blank and oversized job descriptions',
      build: () => bloc,
      act: (bloc) {
        bloc.add(const MatchResumeToJob('res-1', '   '));
        bloc.add(MatchResumeToJob('res-1', 'x' * 50001));
      },
      expect: () => [
        isA<AiMatchError>().having(
          (s) => s.message,
          'message',
          'Paste a job description before matching',
        ),
        isA<AiMatchError>().having(
          (s) => s.message,
          'message',
          'Job description is too long. Trim it below 50,000 characters.',
        ),
      ],
      verify: (_) {
        verifyNever(() => repository.matchResumeAndJob(any(), any()));
      },
    );

    blocTest<AiMatchBloc, AiMatchState>(
      'surfaces a repository failure message',
      setUp: () {
        when(() => repository.matchResumeAndJob(any(), any())).thenAnswer(
          (_) async => const Left(Failure.rateLimitFailure(message: 'Slow down')),
        );
      },
      build: () => bloc,
      act: (bloc) => bloc.add(MatchResumeToJob('res-1', 'x' * 40)),
      expect: () => [
        isA<AiMatchMatching>(),
        isA<AiMatchError>().having((s) => s.message, 'message', 'Slow down'),
      ],
    );
  });

  group('AiResumeBloc edge guards', () {
    late AiResumeBloc bloc;

    setUp(() {
      bloc = AiResumeBloc(
        AnalyzeResumeUseCase(repository),
        GetResumeAnalysisUseCase(repository),
        GetResumeAnalysesUseCase(repository),
      );
    });

    tearDown(() => bloc.close());

    blocTest<AiResumeBloc, AiResumeState>(
      'AnalyzeResume rejects a blank resume id',
      build: () => bloc,
      act: (bloc) => bloc.add(const AnalyzeResume('   ')),
      expect: () => [
        isA<AiResumeError>().having(
          (s) => s.message,
          'message',
          'Select a resume to analyze',
        ),
      ],
      verify: (_) {
        verifyNever(() => repository.analyzeResume(any()));
      },
    );

    blocTest<AiResumeBloc, AiResumeState>(
      'LoadResumeAnalyses maps a failure to an error state',
      setUp: () {
        when(() => repository.getResumeAnalyses()).thenAnswer(
          (_) async => const Left(Failure.serverFailure(message: 'Unavailable')),
        );
      },
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadResumeAnalyses()),
      expect: () => [
        isA<AiResumeAnalyzing>(),
        isA<AiResumeError>().having((s) => s.message, 'message', 'Unavailable'),
      ],
    );
  });
}
