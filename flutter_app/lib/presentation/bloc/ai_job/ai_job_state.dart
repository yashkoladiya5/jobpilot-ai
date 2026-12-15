import 'package:jobpilot_ai/domain/entities/job_analysis.dart';

sealed class AiJobState {}

class AiJobInitial extends AiJobState {}

class AiJobAnalyzing extends AiJobState {}

class AiJobLoaded extends AiJobState {
  final JobAnalysis analysis;
  AiJobLoaded(this.analysis);
}

class AiJobAnalysesLoaded extends AiJobState {
  final List<JobAnalysis> analyses;
  AiJobAnalysesLoaded(this.analyses);

  bool get isEmpty => analyses.isEmpty;
  int get count => analyses.length;
}

class AiJobError extends AiJobState {
  final String message;
  AiJobError(this.message);
}

/// Convenience predicates shared by job-analysis screens.
extension AiJobStateX on AiJobState {
  bool get isBusy => this is AiJobAnalyzing;

  String? get errorMessage => this is AiJobError
      ? ((this as AiJobError).message.trim().isEmpty
          ? 'Job analysis failed.'
          : (this as AiJobError).message.trim())
      : null;

  /// The loaded analysis, or null in every other state.
  JobAnalysis? get analysisOrNull =>
      this is AiJobLoaded ? (this as AiJobLoaded).analysis : null;

  /// True when a non-empty analyses list has been received.
  bool get hasAnalyses => this is AiJobAnalysesLoaded &&
      (this as AiJobAnalysesLoaded).analyses.isNotEmpty;
}
