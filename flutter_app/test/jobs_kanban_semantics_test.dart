import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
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
import 'package:jobpilot_ai/presentation/pages/jobs/jobs_kanban_view.dart';

/// Records the status changes the board dispatches so the semantics test can
/// assert the accessibility path reaches the repository, not just the UI.
class RecordingJobRepository implements JobRepository {
  final List<String> updatedIds = [];
  final List<ApplicationStatus?> updatedStatuses = [];

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs({
    ApplicationStatus? status,
  }) async =>
      const Right([]);

  @override
  Future<Either<Failure, JobApplication>> getJobById(String id) async => Right(
        JobApplication(
          id: id,
          companyName: 'Acme Corp',
          role: 'Software Engineer',
          status: ApplicationStatus.saved,
          appliedDate: DateTime.utc(2026),
        ),
      );

  @override
  Future<Either<Failure, JobApplication>> createJob(CreateJobParams params) =>
      throw UnimplementedError();

  @override
  Future<Either<Failure, JobApplication>> updateJob(
    String id,
    UpdateJobParams params,
  ) async {
    updatedIds.add(id);
    updatedStatuses.add(params.status);
    return Right(
      JobApplication(
        id: id,
        companyName: 'Acme Corp',
        role: 'Software Engineer',
        status: params.status ?? ApplicationStatus.saved,
        appliedDate: DateTime.utc(2026),
      ),
    );
  }

  @override
  Future<Either<Failure, Unit>> deleteJob(String id) async =>
      const Right(unit);

  @override
  Future<Either<Failure, Map<String, dynamic>>> getJobsAnalytics() async =>
      const Right({'total': 0});

  @override
  Future<Either<Failure, List<JobApplication>>> searchJobs(String query) async =>
      const Right([]);
}

void main() {
  testWidgets('custom semantics actions move a job to another stage',
      (tester) async {
    tester.view.physicalSize = const Size(2000, 1200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final repository = RecordingJobRepository();
    final bloc = JobBloc(
      getJobsUseCase: GetJobsUseCase(repository),
      getJobUseCase: GetJobUseCase(repository),
      createJobUseCase: CreateJobUseCase(repository),
      updateJobUseCase: UpdateJobUseCase(repository),
      deleteJobUseCase: DeleteJobUseCase(repository),
      jobRepository: repository,
    );
    addTearDown(bloc.close);

    final savedJob = JobApplication(
      id: 'job-1',
      companyName: 'Acme Corp',
      role: 'Software Engineer',
      status: ApplicationStatus.saved,
      appliedDate: DateTime.utc(2026, 12, 1),
    );

    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: BlocProvider<JobBloc>.value(
          value: bloc,
          child: JobsKanbanView(jobs: [savedJob]),
        ),
      ),
    ));
    await tester.pumpAndSettle();

    // The draggable card is wrapped in a Semantics widget exposing one
    // "Move to <stage>" action for every stage except its own. Invoke the
    // action closure directly: it is the same callback assistive
    // technologies dispatch through the semantics pipeline.
    final cardFinder = find.byWidgetPredicate(
      (widget) =>
          widget is Semantics && widget.properties.customSemanticsActions != null,
    );
    expect(cardFinder, findsOneWidget);

    final actions =
        tester.widget<Semantics>(cardFinder).properties.customSemanticsActions!;
    // The card's own stage (Saved) must not offer a move action.
    expect(
      actions.keys.any((action) => action.label == 'Move to Saved'),
      isFalse,
    );
    expect(actions.length, 5);

    final move = actions.entries.firstWhere(
      (entry) => entry.key.label == 'Move to Applied',
    );
    move.value();
    await tester.pumpAndSettle();

    expect(repository.updatedIds, ['job-1']);
    expect(repository.updatedStatuses.single, ApplicationStatus.applied);
  });
}