import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';

sealed class InterviewState {}

class InterviewInitial extends InterviewState {}

class InterviewLoading extends InterviewState {}

class InterviewSessionsLoaded extends InterviewState {
  final List<InterviewSession> sessions;
  InterviewSessionsLoaded(this.sessions);

  bool get isEmpty => sessions.isEmpty;
  int get count => sessions.length;
}

class InterviewSessionLoaded extends InterviewState {
  final InterviewSession session;
  InterviewSessionLoaded(this.session);
}

class InterviewAnswerSubmitting extends InterviewState {}

class InterviewResultLoaded extends InterviewState {
  final InterviewResult result;
  final InterviewSession session;
  InterviewResultLoaded(this.result, this.session);
}

class InterviewGenerated extends InterviewState {
  final InterviewSession session;
  InterviewGenerated(this.session);
}

class InterviewError extends InterviewState {
  final String message;
  InterviewError(this.message);
}

/// Convenience predicates shared by interview screens.
extension InterviewStateX on InterviewState {
  bool get isBusy =>
      this is InterviewLoading || this is InterviewAnswerSubmitting;

  String? get errorMessage => this is InterviewError
      ? ((this as InterviewError).message.trim().isEmpty
          ? 'Interview request failed.'
          : (this as InterviewError).message.trim())
      : null;

  /// The session currently being answered, null when none is active.
  InterviewSession? get activeSession {
    final state = this;
    if (state is InterviewSessionLoaded) return state.session;
    if (state is InterviewGenerated) return state.session;
    if (state is InterviewResultLoaded) return state.session;
    return null;
  }

  /// True while an answer is being submitted.
  bool get isSubmitting => this is InterviewAnswerSubmitting;
}
