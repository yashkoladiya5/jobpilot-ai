import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

part 'job_state.freezed.dart';

@freezed
sealed class JobState with _$JobState {
  const factory JobState.initial() = JobInitial;
  const factory JobState.loading() = JobLoading;
  const factory JobState.jobsLoaded(List<JobApplication> jobs) = JobsLoaded;
  const factory JobState.jobDetailLoaded(JobApplication job) = JobDetailLoaded;
  const factory JobState.analyticsLoaded(Map<String, dynamic> analytics) = AnalyticsLoaded;
  const factory JobState.searchResultsLoaded(List<JobApplication> results) = SearchResultsLoaded;
  const factory JobState.operationSuccess(String message) = JobOperationSuccess;
  const factory JobState.error(String message) = JobError;
}

/// Convenience predicates shared by job list and detail screens.
extension JobStateX on JobState {
  bool get isBusy => this is JobLoading;

  List<JobApplication>? get jobsOrNull {
    final state = this;
    if (state is JobsLoaded) return state.jobs;
    if (state is SearchResultsLoaded) return state.results;
    return null;
  }

  JobApplication? get jobOrNull =>
      this is JobDetailLoaded ? (this as JobDetailLoaded).job : null;

  int? get jobCount => jobsOrNull?.length;

  String? get errorMessage {
    final state = this;
    if (state is JobError) {
      final trimmed = state.message.trim();
      return trimmed.isEmpty ? 'Job request failed.' : trimmed;
    }
    return null;
  }
}
