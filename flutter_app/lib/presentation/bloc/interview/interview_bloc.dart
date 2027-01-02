import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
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

  /// True while any interview request is in flight.
  bool get _isBusy =>
      state is InterviewLoading || state is InterviewAnswerSubmitting;

  Future<void> _onLoadSessions(
    LoadInterviewSessions event,
    Emitter<InterviewState> emit,
  ) async {
    if (_isBusy) return;
    emit(InterviewLoading());
    final result = await _getSessionsUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(InterviewError(failure.userMessage)),
      (sessions) => emit(InterviewSessionsLoaded(sessions)),
    );
  }

  Future<void> _onLoadSession(
    LoadInterviewSession event,
    Emitter<InterviewState> emit,
  ) async {
    final id = event.sessionId.trim();
    if (id.isEmpty) {
      emit(InterviewError('Session id is required'));
      return;
    }
    if (_isBusy) return;
    emit(InterviewLoading());
    final result = await _getSessionUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(InterviewError(failure.userMessage)),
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
    if (_isBusy) return;
    final sessionId = event.sessionId.trim();
    final questionId = event.questionId.trim();
    final answer = event.answer.trim();
    if (sessionId.isEmpty) {
      emit(InterviewError('Session id is required'));
      return;
    }
    if (questionId.isEmpty) {
      emit(InterviewError('Question id is required'));
      return;
    }
    if (answer.isEmpty) {
      emit(InterviewError('Answer cannot be empty'));
      return;
    }
    emit(InterviewAnswerSubmitting());
    final result = await _submitAnswerUseCase(questionId, answer);
    if (emit.isDone) return;
    await result.fold(
      (failure) async => emit(InterviewError(failure.userMessage)),
      (_) async {
        // Reload the session so the UI reflects the updated question progress.
        final sessionResult = await _getSessionUseCase(sessionId);
        if (emit.isDone) return;
        sessionResult.fold(
          // Do not leave the UI stuck in the submitting state on a failed
          // reload; surface the failure so the answer can be retried.
          (failure) => emit(InterviewError(failure.userMessage)),
          (session) => emit(InterviewSessionLoaded(session)),
        );
      },
    );
  }

  Future<void> _onComplete(
    CompleteInterview event,
    Emitter<InterviewState> emit,
  ) async {
    final id = event.sessionId.trim();
    if (id.isEmpty) {
      emit(InterviewError('Session id is required'));
      return;
    }
    if (_isBusy) return;
    emit(InterviewLoading());
    final result = await _completeUseCase(id);
    if (emit.isDone) return;
    // Await the fold so the handler does not finish before the session reload
    // completes (an un-awaited async callback can emit after the bloc closes).
    await result.fold(
      (failure) async => emit(InterviewError(failure.userMessage)),
      (resultData) async {
        final sessionResult = await _getSessionUseCase(id);
        if (emit.isDone) return;
        sessionResult.fold(
          (failure) => emit(InterviewError(failure.userMessage)),
          (session) => emit(InterviewResultLoaded(resultData, session)),
        );
      },
    );
  }

  Future<void> _onLoadResult(
    LoadInterviewResult event,
    Emitter<InterviewState> emit,
  ) async {
    final id = event.sessionId.trim();
    if (id.isEmpty) {
      emit(InterviewError('Session id is required'));
      return;
    }
    if (_isBusy) return;
    emit(InterviewLoading());
    // Start both requests before awaiting either: they are independent, so
    // running them concurrently halves the wait on the result screen.
    final resultFuture = _getResultUseCase(id);
    final sessionFuture = _getSessionUseCase(id);
    final resultResult = await resultFuture;
    if (emit.isDone) return;
    final sessionResult = await sessionFuture;
    if (emit.isDone) return;
    resultResult.fold(
      (failure) => emit(InterviewError(failure.userMessage)),
      (resultData) => sessionResult.fold(
        (failure) => emit(InterviewError(failure.userMessage)),
        (session) => emit(InterviewResultLoaded(resultData, session)),
      ),
    );
  }

  /// True while any interview request is in flight.
  bool get isBusy => _isBusy;

  /// The session currently in focus, if any.
  InterviewSession? get activeSession => state.activeSession;

  /// Reloads the session list without constructing an event in the UI.
  Future<void> refreshSessions() async => add(const LoadInterviewSessions());
}
