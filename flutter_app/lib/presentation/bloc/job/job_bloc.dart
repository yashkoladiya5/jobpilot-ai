import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/domain/usecases/job/create_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/delete_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_jobs_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/update_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';

@injectable
class JobBloc extends Bloc<JobEvent, JobState> {
  final GetJobsUseCase getJobsUseCase;
  final GetJobUseCase getJobUseCase;
  final CreateJobUseCase createJobUseCase;
  final UpdateJobUseCase updateJobUseCase;
  final DeleteJobUseCase deleteJobUseCase;
  final JobRepository jobRepository;

  JobBloc({
    required this.getJobsUseCase,
    required this.getJobUseCase,
    required this.createJobUseCase,
    required this.updateJobUseCase,
    required this.deleteJobUseCase,
    required this.jobRepository,
  }) : super(const JobInitial()) {
    on<LoadJobs>(_onLoadJobs);
    on<LoadJobDetail>(_onLoadJobDetail);
    on<CreateJob>(_onCreateJob);
    on<UpdateJob>(_onUpdateJob);
    on<DeleteJob>(_onDeleteJob);
    on<LoadJobsAnalytics>(_onLoadJobsAnalytics);
    on<SearchJobs>(_onSearchJobs);
  }

  Future<void> _onLoadJobs(
    LoadJobs event,
    Emitter<JobState> emit,
  ) async {
    // Coalesce rapid reloads (e.g. pull-to-refresh while a load is running).
    if (state is JobLoading) return;
    emit(const JobLoading());
    final result = await getJobsUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (jobs) => emit(JobsLoaded(jobs)),
    );
  }

  Future<void> _onLoadJobDetail(
    LoadJobDetail event,
    Emitter<JobState> emit,
  ) async {
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const JobError('Job id is required'));
      return;
    }
    if (state is JobLoading) return;
    emit(const JobLoading());
    final result = await getJobUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (job) => emit(JobDetailLoaded(job)),
    );
  }

  Future<void> _onCreateJob(
    CreateJob event,
    Emitter<JobState> emit,
  ) async {
    if (state is JobLoading) return;
    final params = event.params;
    if (params.companyName.trim().isEmpty || params.role.trim().isEmpty) {
      emit(const JobError('Company Name and Role cannot be empty'));
      return;
    }

    emit(const JobLoading());
    final result = await createJobUseCase(event.params);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (_) {
        emit(const JobOperationSuccess('Job created successfully'));
        add(const LoadJobs()); // Auto reload the jobs list in background
      },
    );
  }

  Future<void> _onUpdateJob(
    UpdateJob event,
    Emitter<JobState> emit,
  ) async {
    if (state is JobLoading) return;
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const JobError('Job id is required'));
      return;
    }
    final params = event.params;
    // Partial updates are legitimate: the kanban board and status chips
    // change only `status`. Reject fields that were explicitly blanked, and
    // treat an update carrying no fields as an error instead of firing a
    // meaningless PATCH. (Creation still requires company and role.)
    if (params.companyName != null && params.companyName!.trim().isEmpty) {
      emit(const JobError('Company Name cannot be empty'));
      return;
    }
    if (params.role != null && params.role!.trim().isEmpty) {
      emit(const JobError('Role cannot be empty'));
      return;
    }
    final hasChanges = params.companyName != null ||
        params.role != null ||
        params.jobUrl != null ||
        params.salaryRange != null ||
        params.location != null ||
        params.status != null ||
        params.notes != null ||
        params.resumeId != null ||
        params.appliedDate != null;
    if (!hasChanges) {
      emit(const JobError('No fields to update'));
      return;
    }

    emit(const JobLoading());
    final result = await updateJobUseCase(id, params);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (_) {
        emit(const JobOperationSuccess('Job updated successfully'));
        add(const LoadJobs());
      },
    );
  }

  Future<void> _onDeleteJob(
    DeleteJob event,
    Emitter<JobState> emit,
  ) async {
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const JobError('Job id is required'));
      return;
    }
    if (state is JobLoading) return;
    emit(const JobLoading());
    final result = await deleteJobUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (_) {
        emit(const JobOperationSuccess('Job deleted successfully'));
        add(const LoadJobs());
      },
    );
  }

  Future<void> _onLoadJobsAnalytics(
    LoadJobsAnalytics event,
    Emitter<JobState> emit,
  ) async {
    if (state is JobLoading) return;
    emit(const JobLoading());
    final result = await jobRepository.getJobsAnalytics();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (analytics) => emit(AnalyticsLoaded(analytics)),
    );
  }

  Future<void> _onSearchJobs(
    SearchJobs event,
    Emitter<JobState> emit,
  ) async {
    final query = event.query.trim();
    // One message covers both blank and too-short queries; the two separate
    // checks previously contradicted each other for a single character.
    if (query.length < 2) {
      emit(const JobError('Enter at least 2 characters to search'));
      return;
    }

    if (state is JobLoading) return;
    emit(const JobLoading());
    final result = await jobRepository.searchJobs(query);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(JobError(failure.userMessage)),
      (results) => emit(SearchResultsLoaded(results)),
    );
  }

  /// True while any job request is in flight.
  bool get isBusy => state is JobLoading;

  /// Reloads the job list without constructing an event in the UI.
  Future<void> refreshJobs() async => add(const LoadJobs());
}
