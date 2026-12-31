import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/domain/usecases/job/create_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/delete_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_jobs_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/update_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';

class _FakeJobRepository implements JobRepository {
  Either<Failure, List<JobApplication>> getJobsResult = const Right([]);
  Either<Failure, JobApplication>? getJobResult;
  Either<Failure, JobApplication>? createResult;
  Either<Failure, JobApplication>? updateResult;
  Either<Failure, void>? deleteResult;
  Either<Failure, Map<String, dynamic>>? analyticsResult;
  Either<Failure, List<JobApplication>>? searchResult;
  int getJobsCalls = 0;
  int deleteCalls = 0;

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs({
    ApplicationStatus? status,
  }) async {
    getJobsCalls++;
    return getJobsResult;
  }

  @override
  Future<Either<Failure, JobApplication>> getJobById(String id) async =>
      getJobResult ??
      Left(Failure.serverFailure(message: 'missing $id'));

  @override
  Future<Either<Failure, JobApplication>> createJob(
    CreateJobParams params,
  ) async =>
      createResult ??
      const Left(Failure.serverFailure(message: 'create failed'));

  @override
  Future<Either<Failure, JobApplication>> updateJob(
    String id,
    UpdateJobParams params,
  ) async =>
      updateResult ??
      const Left(Failure.serverFailure(message: 'update failed'));

  @override
  Future<Either<Failure, void>> deleteJob(String id) async {
    deleteCalls++;
    return deleteResult ??
        const Left(Failure.serverFailure(message: 'delete failed'));
  }

  @override
  Future<Either<Failure, Map<String, dynamic>>> getJobsAnalytics() async =>
      analyticsResult ??
      const Left(Failure.serverFailure(message: 'analytics failed'));

  @override
  Future<Either<Failure, List<JobApplication>>> searchJobs(
    String query,
  ) async =>
      searchResult ??
      const Left(Failure.serverFailure(message: 'search failed'));
}

JobApplication _job() => JobApplication(
      id: 'job-1',
      companyName: 'Acme',
      role: 'Engineer',
      status: ApplicationStatus.applied,
      appliedDate: DateTime.utc(2026),
    );

void main() {
  late _FakeJobRepository repository;
  late JobBloc bloc;

  setUp(() {
    repository = _FakeJobRepository();
    bloc = JobBloc(
      getJobsUseCase: GetJobsUseCase(repository),
      getJobUseCase: GetJobUseCase(repository),
      createJobUseCase: CreateJobUseCase(repository),
      updateJobUseCase: UpdateJobUseCase(repository),
      deleteJobUseCase: DeleteJobUseCase(repository),
      jobRepository: repository,
    );
  });

  tearDown(() => bloc.close());

  blocTest<JobBloc, JobState>(
    'LoadJobDetail rejects a blank id',
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobDetail('  ')),
    expect: () => [const JobError('Job id is required')],
  );

  blocTest<JobBloc, JobState>(
    'LoadJobDetail maps a repository failure',
    setUp: () {
      repository.getJobResult =
          const Left(Failure.notFoundFailure(message: 'No such job'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobDetail('job-9')),
    expect: () => [
      const JobLoading(),
      const JobError('No such job'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'CreateJob maps a repository failure',
    build: () => bloc,
    act: (bloc) => bloc.add(const CreateJob(CreateJobParams(
      companyName: 'Acme',
      role: 'Engineer',
    ))),
    expect: () => [
      const JobLoading(),
      const JobError('create failed'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'UpdateJob rejects blank ids and blank required fields',
    build: () => bloc,
    act: (bloc) {
      bloc.add(const UpdateJob('  ', UpdateJobParams(status: ApplicationStatus.applied)));
      bloc.add(const UpdateJob(
        'job-1',
        UpdateJobParams(companyName: '   '),
      ));
      bloc.add(const UpdateJob('job-1', UpdateJobParams(role: '  ')));
    },
    expect: () => [
      const JobError('Job id is required'),
      const JobError('Company Name cannot be empty'),
      const JobError('Role cannot be empty'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'UpdateJob maps a repository failure',
    setUp: () {
      repository.updateResult =
          const Left(Failure.validationFailure(message: 'Bad update'));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const UpdateJob(
      'job-1',
      UpdateJobParams(location: 'Berlin'),
    )),
    expect: () => [
      const JobLoading(),
      const JobError('Bad update'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'DeleteJob emits success and reloads the list',
    setUp: () {
      repository.deleteResult = const Right(null);
      repository.getJobsResult = Right([_job()]);
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const DeleteJob('job-1')),
    expect: () => [
      const JobLoading(),
      const JobOperationSuccess('Job deleted successfully'),
      const JobLoading(),
      JobsLoaded([_job()]),
    ],
    verify: (_) {
      expect(repository.deleteCalls, 1);
      expect(repository.getJobsCalls, 1);
    },
  );

  blocTest<JobBloc, JobState>(
    'DeleteJob maps a repository failure',
    build: () => bloc,
    act: (bloc) => bloc.add(const DeleteJob('job-1')),
    expect: () => [
      const JobLoading(),
      const JobError('delete failed'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'LoadJobsAnalytics emits analytics on success',
    setUp: () {
      repository.analyticsResult = const Right({'total': 4});
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobsAnalytics()),
    expect: () => [
      const JobLoading(),
      const AnalyticsLoaded({'total': 4}),
    ],
  );

  blocTest<JobBloc, JobState>(
    'LoadJobsAnalytics maps a failure',
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobsAnalytics()),
    expect: () => [
      const JobLoading(),
      const JobError('analytics failed'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'SearchJobs maps a repository failure',
    build: () => bloc,
    act: (bloc) => bloc.add(const SearchJobs('flutter')),
    expect: () => [
      const JobLoading(),
      const JobError('search failed'),
    ],
  );

  blocTest<JobBloc, JobState>(
    'LoadJobs is ignored while a load is already in flight',
    seed: () => const JobLoading(),
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadJobs()),
    expect: () => <JobState>[],
    verify: (_) {
      expect(repository.getJobsCalls, 0);
    },
  );
}
