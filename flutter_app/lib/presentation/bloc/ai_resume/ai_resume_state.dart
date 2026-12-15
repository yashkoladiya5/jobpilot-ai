import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';

sealed class AiResumeState {}

class AiResumeInitial extends AiResumeState {}

class AiResumeAnalyzing extends AiResumeState {}

class AiResumeLoaded extends AiResumeState {
  final ResumeAnalysis analysis;
  AiResumeLoaded(this.analysis);
}

class AiResumeAnalysesLoaded extends AiResumeState {
  final List<ResumeAnalysis> analyses;
  AiResumeAnalysesLoaded(this.analyses);

  bool get isEmpty => analyses.isEmpty;
  int get count => analyses.length;
}

class AiResumeError extends AiResumeState {
  final String message;
  AiResumeError(this.message);
}

/// Convenience predicates shared by resume-analysis screens.
extension AiResumeStateX on AiResumeState {
  bool get isBusy => this is AiResumeAnalyzing;

  String? get errorMessage => this is AiResumeError
      ? ((this as AiResumeError).message.trim().isEmpty
          ? 'Resume analysis failed.'
          : (this as AiResumeError).message.trim())
      : null;

  /// The loaded analysis, or null in every other state.
  ResumeAnalysis? get analysisOrNull =>
      this is AiResumeLoaded ? (this as AiResumeLoaded).analysis : null;

  /// True when a non-empty analyses list has been received.
  bool get hasAnalyses => this is AiResumeAnalysesLoaded &&
      (this as AiResumeAnalysesLoaded).analyses.isNotEmpty;
}
