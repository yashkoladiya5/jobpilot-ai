import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/domain/usecases/ai/complete_interview_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_result_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_session_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_sessions_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/submit_answer_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_event.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';

@injectable
class InterviewBloc extends Bloc<InterviewEvent, InterviewState> {
  final GetInterviewSessionsUseCase _getSessionsUseCase;
  final GetInterviewSessionUseCase _getSessionUseCase;
  final SubmitAnswerUseCase _submitAnswerUseCase;
  final CompleteInterviewUseCase _completeUseCase;
  final GetInterviewResultUseCase _getResultUseCase;

  InterviewBloc(
    this._getSessionsUseCase,
    this._getSessionUseCase,
    this._submitAnswerUseCase,
    this._completeUseCase,
    this._getResultUseCase,
  ) : super(InterviewInitial()) {
    on<LoadInterviewSessions>(_onLoadSessions);
    on<LoadInterviewSession>(_onLoadSession);
    on<GenerateInterview>(_onGenerate);
    on<SubmitAnswer>(_onSubmitAnswer);
    on<CompleteInterview>(_onComplete);
    on<LoadInterviewResult>(_onLoadResult);
  }

  Future<void> _onLoadSessions(
    LoadInterviewSessions event,
    Emitter<InterviewState> emit,
  ) async {
    emit(InterviewLoading());
    final result = await _getSessionsUseCase();
    result.fold(
      (failure) => emit(InterviewError(failure.message)),
      (sessions) => emit(InterviewSessionsLoaded(sessions)),
    );
  }

  Future<void> _onLoadSession(
    LoadInterviewSession event,
    Emitter<InterviewState> emit,
  ) async {
    emit(InterviewLoading());
    final result = await _getSessionUseCase(event.sessionId);
    result.fold(
      (failure) => emit(InterviewError(failure.message)),
      (session) => emit(InterviewSessionLoaded(session)),
    );
  }

  Future<void> _onGenerate(
    GenerateInterview event,
    Emitter<InterviewState> emit,
  ) async {
    // Generation is driven from a job analysis context; the UI flow passes a
    // job analysis id through the detail screen, not company/role strings.
    emit(InterviewError(
      'Select a job analysis first to generate interview questions.',
    ));
  }

  Future<void> _onSubmitAnswer(
    SubmitAnswer event,
    Emitter<InterviewState> emit,
  ) async {
    emit(InterviewAnswerSubmitting());
    final result = await _submitAnswerUseCase(event.questionId, event.answer);
    result.fold(
      (failure) => emit(InterviewError(failure.message)),
      (_) => emit(InterviewAnswerSubmitting()),
    );
  }

  Future<void> _onComplete(
    CompleteInterview event,
    Emitter<InterviewState> emit,
  ) async {
    emit(InterviewLoading());
    final result = await _completeUseCase(event.sessionId);
    result.fold(
      (failure) => emit(InterviewError(failure.message)),
      (resultData) async {
        final sessionResult = await _getSessionUseCase(event.sessionId);
        sessionResult.fold(
          (failure) => emit(InterviewError(failure.message)),
          (session) => emit(InterviewResultLoaded(resultData, session)),
        );
      },
    );
  }

  Future<void> _onLoadResult(
    LoadInterviewResult event,
    Emitter<InterviewState> emit,
  ) async {
    emit(InterviewLoading());
    final resultResult = await _getResultUseCase(event.sessionId);
    final sessionResult = await _getSessionUseCase(event.sessionId);
    resultResult.fold(
      (failure) => emit(InterviewError(failure.message)),
      (resultData) => sessionResult.fold(
        (failure) => emit(InterviewError(failure.message)),
        (session) => emit(InterviewResultLoaded(resultData, session)),
      ),
    );
  }
}
