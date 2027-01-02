import 'package:bloc_test/bloc_test.dart';
import 'package:flutter_test/flutter_test.dart';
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

  group('busy guards while submitting an answer', () {
    blocTest<InterviewBloc, InterviewState>(
      'CompleteInterview is ignored during answer submission',
      seed: () => InterviewAnswerSubmitting(),
      build: () => bloc,
      act: (bloc) => bloc.add(const CompleteInterview('s1')),
      expect: () => <InterviewState>[],
      verify: (_) {
        verifyNever(() => repository.completeInterview(any()));
      },
    );

    blocTest<InterviewBloc, InterviewState>(
      'LoadInterviewResult is ignored during answer submission',
      seed: () => InterviewAnswerSubmitting(),
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadInterviewResult('s1')),
      expect: () => <InterviewState>[],
      verify: (_) {
        verifyNever(() => repository.getInterviewResult(any()));
        verifyNever(() => repository.getInterviewSession(any()));
      },
    );

    blocTest<InterviewBloc, InterviewState>(
      'LoadInterviewSessions is ignored during answer submission',
      seed: () => InterviewAnswerSubmitting(),
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadInterviewSessions()),
      expect: () => <InterviewState>[],
      verify: (_) {
        verifyNever(() => repository.getInterviewSessions());
      },
    );

    blocTest<InterviewBloc, InterviewState>(
      'LoadInterviewSession is ignored during answer submission',
      seed: () => InterviewAnswerSubmitting(),
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadInterviewSession('s1')),
      expect: () => <InterviewState>[],
      verify: (_) {
        verifyNever(() => repository.getInterviewSession(any()));
      },
    );
  });

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer is ignored during initial loading',
    seed: () => InterviewLoading(),
    build: () => bloc,
    act: (bloc) =>
        bloc.add(const SubmitAnswer('s1', 'q1', 'A valid answer body')),
    expect: () => <InterviewState>[],
    verify: (_) {
      verifyNever(() => repository.submitAnswer(any(), any()));
    },
  );
}
