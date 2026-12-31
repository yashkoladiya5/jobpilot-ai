import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/complete_interview_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_result_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_session_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_sessions_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/submit_answer_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_event.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

const _longAnswer =
    'I led a team of five engineers through a major platform migration.';

InterviewSession _session({int answered = 0}) => InterviewSession(
      id: 's1',
      companyName: 'Acme',
      role: 'Engineer',
      status: 'in_progress',
      totalQuestions: 1,
      answeredQuestions: answered,
      questions: const [],
      createdAt: DateTime.utc(2026),
    );

InterviewResult _result() => InterviewResult(
      overallScore: 80,
      categoryScores: const {'technical': 85},
      strengths: const ['Clarity'],
      improvementAreas: const ['Depth'],
      summary: 'Good.',
    );

void main() {
  late _MockAiRepository repository;
  late InterviewBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = InterviewBloc(
      GetInterviewSessionsUseCase(repository),
      GetInterviewSessionUseCase(repository),
      SubmitAnswerUseCase(repository),
      CompleteInterviewUseCase(repository),
      GetInterviewResultUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewSessions maps a failure',
    setUp: () {
      when(() => repository.getInterviewSessions()).thenAnswer(
        (_) async => const Left(Failure.networkFailure(message: 'offline')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewSessions()),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'offline'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewSession maps a failure',
    setUp: () {
      when(() => repository.getInterviewSession('s1')).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'missing')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewSession('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'missing'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer reports a submit failure and exits submitting state',
    setUp: () {
      when(() => repository.submitAnswer('q1', _longAnswer)).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'submit failed')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', 'q1', _longAnswer)),
    expect: () => [
      isA<InterviewAnswerSubmitting>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'submit failed'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer reports a failure while reloading the session',
    setUp: () {
      when(() => repository.submitAnswer('q1', _longAnswer))
          .thenAnswer((_) async => const Right({'ok': true}));
      when(() => repository.getInterviewSession('s1')).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'reload failed')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', 'q1', _longAnswer)),
    expect: () => [
      isA<InterviewAnswerSubmitting>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'reload failed'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer ignores duplicate submissions while one is in flight',
    seed: () => InterviewAnswerSubmitting(),
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', 'q1', _longAnswer)),
    expect: () => <InterviewState>[],
    verify: (_) {
      verifyNever(() => repository.submitAnswer(any(), any()));
    },
  );

  blocTest<InterviewBloc, InterviewState>(
    'CompleteInterview maps a failure',
    setUp: () {
      when(() => repository.completeInterview('s1')).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'complete failed')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const CompleteInterview('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'complete failed'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'CompleteInterview maps a session reload failure',
    setUp: () {
      when(() => repository.completeInterview('s1'))
          .thenAnswer((_) async => Right(_result()));
      when(() => repository.getInterviewSession('s1')).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'reload failed')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const CompleteInterview('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'reload failed'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewResult rejects a blank id',
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewResult('  ')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Session id is required'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewResult maps a result failure',
    setUp: () {
      when(() => repository.getInterviewResult('s1')).thenAnswer(
        (_) async => const Left(Failure.notFoundFailure(message: 'no result')),
      );
      when(() => repository.getInterviewSession('s1')).thenAnswer(
        (_) async => Right(_session()),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewResult('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'no result'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewResult maps a session failure after a valid result',
    setUp: () {
      when(() => repository.getInterviewResult('s1'))
          .thenAnswer((_) async => Right(_result()));
      when(() => repository.getInterviewSession('s1')).thenAnswer(
        (_) async => const Left(Failure.serverFailure(message: 'session gone')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewResult('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewError>().having((s) => s.message, 'message', 'session gone'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'GenerateInterview explains that a job analysis is required',
    build: () => bloc,
    act: (bloc) => bloc.add(const GenerateInterview('Acme', 'Engineer')),
    expect: () => [
      isA<InterviewError>().having(
        (s) => s.message,
        'message',
        'Select a job analysis first to generate interview questions.',
      ),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer reloads the updated session on success',
    setUp: () {
      when(() => repository.submitAnswer('q1', _longAnswer))
          .thenAnswer((_) async => const Right({'ok': true}));
      when(() => repository.getInterviewSession('s1'))
          .thenAnswer((_) async => Right(_session(answered: 1)));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', 'q1', _longAnswer)),
    expect: () => [
      isA<InterviewAnswerSubmitting>(),
      isA<InterviewSessionLoaded>()
          .having((s) => s.session.answeredQuestions, 'answered', 1),
    ],
  );
}
