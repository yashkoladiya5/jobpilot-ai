import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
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

void main() {
  test('refreshSessions recovers after an error state', () async {
    final repository = _MockAiRepository();
    when(() => repository.getInterviewSessions())
        .thenAnswer((_) async => const Right(<InterviewSession>[]));
    final bloc = InterviewBloc(
      GetInterviewSessionsUseCase(repository),
      GetInterviewSessionUseCase(repository),
      SubmitAnswerUseCase(repository),
      CompleteInterviewUseCase(repository),
      GetInterviewResultUseCase(repository),
    );
    addTearDown(bloc.close);

    bloc.emit(InterviewError('previous failure'));
    await bloc.refreshSessions();
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect(bloc.state, isA<InterviewSessionsLoaded>());
  });

  test('refreshSessions is ignored while answer submission is in flight',
      () async {
    final repository = _MockAiRepository();
    final bloc = InterviewBloc(
      GetInterviewSessionsUseCase(repository),
      GetInterviewSessionUseCase(repository),
      SubmitAnswerUseCase(repository),
      CompleteInterviewUseCase(repository),
      GetInterviewResultUseCase(repository),
    );
    addTearDown(bloc.close);

    bloc.emit(InterviewAnswerSubmitting());
    await bloc.refreshSessions();
    for (var i = 0; i < 2; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    verifyNever(() => repository.getInterviewSessions());
    expect(bloc.state, isA<InterviewAnswerSubmitting>());
  });

  test('isBusy covers both loading and answer submission', () {
    final repository = _MockAiRepository();
    final bloc = InterviewBloc(
      GetInterviewSessionsUseCase(repository),
      GetInterviewSessionUseCase(repository),
      SubmitAnswerUseCase(repository),
      CompleteInterviewUseCase(repository),
      GetInterviewResultUseCase(repository),
    );
    addTearDown(bloc.close);

    expect(bloc.isBusy, isFalse);
    bloc.emit(InterviewAnswerSubmitting());
    expect(bloc.isBusy, isTrue);
    bloc.emit(InterviewLoading());
    expect(bloc.isBusy, isTrue);
  });

  test('failed answer submission unlocks later loads', () async {
    final repository = _MockAiRepository();
    when(() => repository.submitAnswer(any(), any())).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'submit failed')),
    );
    when(() => repository.getInterviewSessions())
        .thenAnswer((_) async => const Right(<InterviewSession>[]));
    final bloc = InterviewBloc(
      GetInterviewSessionsUseCase(repository),
      GetInterviewSessionUseCase(repository),
      SubmitAnswerUseCase(repository),
      CompleteInterviewUseCase(repository),
      GetInterviewResultUseCase(repository),
    );
    addTearDown(bloc.close);

    bloc.add(const SubmitAnswer(
      's1',
      'q1',
      'I led a team through a migration.',
    ));
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect(bloc.state, isA<InterviewError>());
    expect(bloc.isBusy, isFalse);

    await bloc.refreshSessions();
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect(bloc.state, isA<InterviewSessionsLoaded>());
  });
}
