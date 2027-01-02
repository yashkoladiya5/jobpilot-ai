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

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer reports a missing session id separately',
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('   ', 'q1', 'A valid answer body')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Session id is required'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer reports a missing question id separately',
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', '', 'A valid answer body')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Question id is required'),
    ],
  );

  blocTest<InterviewBloc, InterviewState>(
    'SubmitAnswer reports a blank answer separately',
    build: () => bloc,
    act: (bloc) => bloc.add(const SubmitAnswer('s1', 'q1', ' \n ')),
    expect: () => [
      isA<InterviewError>()
          .having((s) => s.message, 'message', 'Answer cannot be empty'),
    ],
  );
}
