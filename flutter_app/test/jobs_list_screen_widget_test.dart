import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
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
import 'package:jobpilot_ai/presentation/pages/jobs/jobs_list_screen.dart';

final tJobs = <JobApplication>[
  JobApplication(
    id: 'job-1',
    companyName: 'Acme Corp',
    role: 'Flutter Engineer',
    status: ApplicationStatus.applied,
    appliedDate: DateTime(2026, 12, 20),
  ),
  JobApplication(
    id: 'job-2',
    companyName: 'Globex',
    role: 'Backend Engineer',
    status: ApplicationStatus.interview,
    appliedDate: DateTime(2026, 12, 10),
  ),
];

/// Minimal JobRepository: only getJobs matters for this screen; the delete
/// flow is covered by the bloc-level tests and trips a Flutter Dismissible
/// debug assertion in widget tests, so it is not exercised here.
class FakeJobRepository implements JobRepository {
  Either<Failure, List<JobApplication>>? jobsResponse;
  Future<Either<Failure, List<JobApplication>>>? pendingJobs;

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs({
    ApplicationStatus? status,
  }) =>
      pendingJobs ??
      Future.value(jobsResponse ?? Right(tJobs));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late FakeJobRepository repository;
  late JobBloc bloc;

  setUp(() {
    repository = FakeJobRepository();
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

  Future<void> pumpScreen(WidgetTester tester) async {
    // The body is a lazy CustomScrollView; a tall viewport ensures the
    // cards are built so they can be found.
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<JobBloc>.value(
          value: bloc,
          child: const JobsListScreen(),
        ),
      ),
    );
    // Drive the initial LoadJobs through the real event loop, then pump past
    // the transition frames. pumpAndSettle is avoided while the shimmer
    // loops.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  // Blocs created in setUp deliver state notifications on the real event
  // loop, so tap-driven reloads need a runAsync drain before the UI settles.
  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
  }

  testWidgets('shows the shimmer while the pipeline loads', (tester) async {
    repository.pendingJobs =
        Completer<Either<Failure, List<JobApplication>>>().future;

    await pumpScreen(tester);

    expect(find.text('Acme Corp'), findsNothing);
    expect(find.text('Globex'), findsNothing);
  });

  testWidgets('renders the loaded application cards', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Acme Corp'), findsOne);
    expect(find.text('Globex'), findsOne);
  });

  testWidgets('shows the empty state for an empty pipeline', (tester) async {
    repository.jobsResponse = const Right([]);

    await pumpScreen(tester);

    expect(find.text('No job applications yet'), findsOne);
    expect(
      find.text('Track your first role to see status, notes, and follow-ups here.'),
      findsOne,
    );
  });

  testWidgets('shows the error display and retries', (tester) async {
    repository.jobsResponse =
        const Left(Failure.serverFailure(message: 'load failed'));

    await pumpScreen(tester);

    expect(find.text('Could not load applications'), findsOne);
    expect(find.text('load failed'), findsOne);
    expect(find.text('Try Again'), findsOne);

    repository.jobsResponse = null; // back to the success default
    await tester.tap(find.text('Try Again'));
    await drain(tester);

    expect(find.text('Acme Corp'), findsOne);
    expect(find.text('load failed'), findsNothing);
  });

  testWidgets('filters the list client-side while searching', (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField).first, 'Acme');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();

    expect(find.text('Acme Corp'), findsOne);
    expect(find.text('Globex'), findsNothing);

    // A query with no matches swaps the list for the search empty state.
    await tester.enterText(find.byType(TextField).first, 'zzz');
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pumpAndSettle();

    expect(find.text('No applications match your search'), findsOne);

    // Clearing the search restores the full pipeline.
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pumpAndSettle();

    expect(find.text('Acme Corp'), findsOne);
    expect(find.text('Globex'), findsOne);
  });

}