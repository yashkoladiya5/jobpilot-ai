import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/domain/usecases/job/create_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/delete_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_jobs_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/update_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/edit_job_screen.dart';

final tJob = JobApplication(
  id: 'job-1',
  companyName: 'Acme Corp',
  role: 'Flutter Engineer',
  jobUrl: 'https://careers.example.com/flutter',
  status: ApplicationStatus.applied,
  appliedDate: DateTime(2026, 12),
);

/// Minimal JobRepository: only updateJob (and the auto-reload's getJobs)
/// matter for this screen.
class FakeJobRepository implements JobRepository {
  String? updatedId;
  UpdateJobParams? updatedParams;
  Either<Failure, JobApplication>? updateResponse;

  @override
  Future<Either<Failure, JobApplication>> updateJob(
    String id,
    UpdateJobParams params,
  ) async {
    updatedId = id;
    updatedParams = params;
    return updateResponse ?? Right(tJob);
  }

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs({
    ApplicationStatus? status,
  }) async =>
      const Right([]);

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

  // The success path pops via go_router, so the screen is pushed onto a real
  // router with a home route underneath to pop back to.
  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final router = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Home placeholder')),
          ),
        ),
        GoRoute(
          path: '/edit',
          builder: (context, state) => EditJobScreen(job: tJob),
        ),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<JobBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    router.push('/edit');
    await tester.pumpAndSettle();
  }

  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
  }

  String? fieldText(WidgetTester tester, String label) => tester
      .widget<TextFormField>(find.widgetWithText(TextFormField, label))
      .controller
      ?.text;

  testWidgets('prefills the form from the job', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Edit Job Application'), findsOne);
    expect(fieldText(tester, 'Company Name'), 'Acme Corp');
    expect(fieldText(tester, 'Role'), 'Flutter Engineer');
    expect(fieldText(tester, 'Job URL'), 'https://careers.example.com/flutter');
  });

  testWidgets('updates the job, confirms, and pops back home',
      (tester) async {
    await pumpScreen(tester);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Company Name'),
      'Acme Corporation',
    );
    await tester.tap(find.text('Update Application'));
    await drain(tester);

    expect(repository.updatedId, 'job-1');
    expect(repository.updatedParams?.companyName, 'Acme Corporation');
    // The form sends the full payload: untouched prefilled fields travel
    // along, empty optional fields become null.
    expect(repository.updatedParams?.role, 'Flutter Engineer');
    expect(repository.updatedParams?.jobUrl, 'https://careers.example.com/flutter');
    expect(repository.updatedParams?.salaryRange, isNull);

    // The success cascade may briefly hold the outgoing and incoming
    // snackbars at once; the final state after settling is what counts.
    expect(find.text('Job updated successfully'), findsWidgets);
    await tester.pumpAndSettle();
    expect(find.text('Edit Job Application'), findsNothing);
    expect(find.text('Home placeholder'), findsOne);
    expect(find.text('Job updated successfully'), findsOne);
  });

  testWidgets('surfaces an update failure and keeps the form',
      (tester) async {
    repository.updateResponse =
        const Left(Failure.serverFailure(message: 'update failed'));

    await pumpScreen(tester);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Company Name'),
      'Acme Corporation',
    );
    await tester.tap(find.text('Update Application'));
    await drain(tester);

    expect(find.text('update failed'), findsOne);
    expect(find.text('Edit Job Application'), findsOne);
  });

  testWidgets('asks before discarding unsaved edits', (tester) async {
    await pumpScreen(tester);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Company Name'),
      'Dirty value',
    );
    await tester.pump();

    // Back with unsaved edits must confirm instead of popping.
    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();

    expect(find.text('Discard changes?'), findsOne);
    expect(find.text('Keep editing'), findsOne);

    // Keeping the edit stays on the form.
    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(find.text('Edit Job Application'), findsOne);
    expect(fieldText(tester, 'Company Name'), 'Dirty value');

    // Discarding pops back to the home placeholder.
    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Discard'));
    await tester.pumpAndSettle();

    expect(find.text('Edit Job Application'), findsNothing);
    expect(find.text('Home placeholder'), findsOne);
  });
}