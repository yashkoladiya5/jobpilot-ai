import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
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

InterviewSession buildSession({
  String id = 's1',
  DateTime? createdAt,
  int totalQuestions = 1,
  int answeredQuestions = 0,
}) => InterviewSession(
      id: id,
      companyName: 'Acme',
      role: 'Engineer',
      status: 'in_progress',
      totalQuestions: totalQuestions,
      answeredQuestions: answeredQuestions,
      questions: const [],
      createdAt: createdAt ?? DateTime.utc(2026),
    );

final InterviewResult interviewResult = InterviewResult(
  overallScore: 80,
  categoryScores: const {'technical': 90},
  strengths: const ['Clear communication'],
  improvementAreas: const ['System design depth'],
  summary: 'Solid performance.',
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

  tearDown(() {
    bloc.close();
  });

  test('initial state is InterviewInitial', () {
    expect(bloc.state, isA<InterviewInitial>());
  });

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewSessions sorts sessions newest-first',
    setUp: () {
      final older = buildSession(id: 'old', createdAt: DateTime.utc(2026));
      final newer = buildSession(id: 'new', createdAt: DateTime.utc(2026, 6));
      when(() => repository.getInterviewSessions())
          .thenAnswer((_) async => Right([older, newer]));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewSessions()),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewSessionsLoaded>()
          .having((s) => s.sessions.map((e) => e.id).toList(), 'order',
              ['new', 'old']),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewSession rejects a blank id without calling the repository',
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewSession('   ')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Session id is required'),
    ],
    verify: (_) {
      verifyNever(() => repository.getInterviewSession(any()));
    },
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewSession loads a session by id',
    setUp: () {
      when(() => repository.getInterviewSession('s1'))
          .thenAnswer((_) async => Right(buildSession()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewSession('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewSessionLoaded>()
          .having((s) => s.session.id, 'id', 's1'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer rejects a blank question id with a specific message',
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', '  ', 'A valid answer body')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Question id is required'),
    ],
    verify: (_) {
      verifyNever(() => repository.submitAnswer(any(), any()));
    },
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer rejects empty fields without submitting',
    build: () => bloc,
    act: (bloc) =>
        bloc.add(const SubmitAnswer('s1', 'q1', '   ')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Answer cannot be empty'),
    ],
    verify: (_) {
      verifyNever(() => repository.submitAnswer(any(), any()));
    },
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer submits then reloads the session',
    setUp: () {
      when(() => repository.submitAnswer('q1', any()))
          .thenAnswer((_) async => const Right({'status': 'recorded'}));
      when(() => repository.getInterviewSession('s1'))
          .thenAnswer((_) async =>
              Right(buildSession(answeredQuestions: 1)));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer(
      's1',
      'q1',
      'I led a team of five engineers through a major platform migration.',
    )),
    expect: () => [
      isA<InterviewAnswerSubmitting>(),
      isA<InterviewSessionLoaded>()
          .having((s) => s.session.answeredQuestions, 'answered', 1),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'CompleteInterview rejects a blank id',
    build: () => bloc,
    act: (bloc) => bloc.add(const CompleteInterview('')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Session id is required'),
    ],
    verify: (_) {
      verifyNever(() => repository.completeInterview(any()));
    },
  );

  blocTest<InterviewBloc, InterviewState>(
    'CompleteInterview completes then loads the result with the session',
    setUp: () {
      when(() => repository.completeInterview('s1'))
          .thenAnswer((_) async => Right(interviewResult));
      when(() => repository.getInterviewSession('s1'))
          .thenAnswer((_) async => Right(buildSession()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const CompleteInterview('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewResultLoaded>()
          .having((s) => s.result.overallScore, 'score', 80)
          .having((s) => s.session.id, 'session', 's1'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'LoadInterviewResult fetches result and session together',
    setUp: () {
      when(() => repository.getInterviewResult('s1'))
          .thenAnswer((_) async => Right(interviewResult));
      when(() => repository.getInterviewSession('s1'))
          .thenAnswer((_) async => Right(buildSession()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadInterviewResult('s1')),
    expect: () => [
      isA<InterviewLoading>(),
      isA<InterviewResultLoaded>()
          .having((s) => s.result.summary, 'summary', 'Solid performance.'),
    ],
  );
}