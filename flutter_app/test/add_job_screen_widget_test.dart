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
import 'package:jobpilot_ai/presentation/pages/jobs/add_job_screen.dart';

/// Minimal JobRepository: only createJob (and the auto-reload's getJobs)
/// matter for this screen.
class FakeJobRepository implements JobRepository {
  CreateJobParams? lastCreated;
  Either<Failure, JobApplication>? createResponse;

  @override
  Future<Either<Failure, JobApplication>> createJob(CreateJobParams params) async {
    lastCreated = params;
    return createResponse ??
        Right(
          JobApplication(
            id: 'job-1',
            companyName: params.companyName,
            role: params.role,
            status: ApplicationStatus.applied,
            appliedDate: DateTime(2026, 12),
          ),
        );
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
        GoRoute(path: '/add', builder: (context, state) => const AddJobScreen()),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<JobBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    router.push('/add');
    await tester.pumpAndSettle();

    // Blocs created in setUp deliver state notifications on the real event
    // loop, so tap-driven requests need a runAsync drain before the UI
    // settles.
  }

  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
  }

  Future<void> fillRequiredFields(WidgetTester tester) async {
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Company Name'),
      'Acme Corp',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Role'),
      'Senior Flutter Engineer',
    );
  }

  testWidgets('blocks submission with empty required fields', (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.text('Save Application'));
    await tester.pump();

    expect(find.text('Company name is required'), findsOne);
    expect(find.text('Role is required'), findsOne);
    expect(repository.lastCreated, isNull);
    // The screen stays open on validation failure.
    expect(find.text('Add Job Application'), findsOne);
  });

  testWidgets('rejects a malformed job URL', (tester) async {
    await pumpScreen(tester);
    await fillRequiredFields(tester);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Job URL'),
      'not-a-url',
    );
    await tester.tap(find.text('Save Application'));
    await tester.pump();

    expect(find.text('Please enter a valid URL'), findsOne);
    expect(repository.lastCreated, isNull);
  });

  testWidgets('creates the job, confirms, and pops back home',
      (tester) async {
    await pumpScreen(tester);
    await fillRequiredFields(tester);

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Job URL'),
      'https://careers.example.com/role',
    );
    await tester.tap(find.text('Save Application'));
    await drain(tester);

    // The success cascade may briefly hold the outgoing and incoming
    // snackbars at once; the final state after settling is what counts.
    expect(find.text('Job created successfully'), findsWidgets);
    expect(repository.lastCreated?.companyName, 'Acme Corp');
    expect(repository.lastCreated?.role, 'Senior Flutter Engineer');
    expect(repository.lastCreated?.jobUrl, 'https://careers.example.com/role');

    // The success listener pops the route back to the home placeholder.
    await tester.pumpAndSettle();
    expect(find.text('Add Job Application'), findsNothing);
    expect(find.text('Home placeholder'), findsOne);
    expect(find.text('Job created successfully'), findsOne);
  });

  testWidgets('surfaces a creation failure and keeps the form',
      (tester) async {
    repository.createResponse =
        const Left(Failure.serverFailure(message: 'save failed'));

    await pumpScreen(tester);
    await fillRequiredFields(tester);

    await tester.tap(find.text('Save Application'));
    await drain(tester);

    expect(find.text('save failed'), findsOne);
    // The form stays open on failure.
    expect(find.text('Add Job Application'), findsOne);
  });
}