import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
import 'package:jobpilot_ai/presentation/pages/jobs/job_detail_screen.dart';

final tJob = JobApplication(
  id: 'job-1',
  companyName: 'Google',
  role: 'Flutter Engineer',
  status: ApplicationStatus.interview,
  appliedDate: DateTime(2026, 2, 3),
  notes: 'Recruiter asked for a portfolio link.',
  location: 'Remote',
);

class FakeJobRepository implements JobRepository {
  Either<Failure, JobApplication>? getJobResult;
  Future<Either<Failure, JobApplication>>? pendingJob;
  Either<Failure, Unit>? deleteJobResult;
  int getJobCalls = 0;
  int deleteCalls = 0;

  @override
  Future<Either<Failure, JobApplication>> getJobById(String id) {
    getJobCalls++;
    return pendingJob ?? Future.value(getJobResult ?? Right(tJob));
  }

  @override
  Future<Either<Failure, Unit>> deleteJob(String id) async {
    deleteCalls++;
    return deleteJobResult ?? const Right(unit);
  }

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs({
    ApplicationStatus? status,
  }) async =>
      Right([tJob]);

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

  // The delete flow pops via go_router, so the detail screen is pushed on a
  // real router with a placeholder route underneath to return to.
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
            body: Center(child: Text('Jobs placeholder')),
          ),
        ),
        GoRoute(
          path: '/jobs/:id',
          builder: (context, state) =>
              JobDetailScreen(jobId: state.pathParameters['id']!),
        ),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<JobBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    router.push('/jobs/job-1');
    await tester.pump();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('shows a spinner while the job loads', (tester) async {
    repository.pendingJob = Completer<Either<Failure, JobApplication>>().future;

    await pumpScreen(tester);

    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Google'), findsNothing);
  });

  testWidgets('renders the job details when loaded', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Job Details'), findsOneWidget);
    expect(find.text('Google'), findsWidgets);
    expect(find.text('Flutter Engineer'), findsWidgets);
    expect(find.text('Applied Date'), findsOneWidget);
    expect(find.text('Notes'), findsOneWidget);
    expect(find.text('Recruiter asked for a portfolio link.'), findsOneWidget);
  });

  testWidgets('shows the error display when loading fails and retries',
      (tester) async {
    repository.getJobResult = const Left(
      Failure.serverFailure(message: 'Job fetch failed'),
    );

    await pumpScreen(tester);

    expect(find.text('Job fetch failed'), findsOneWidget);

    repository.getJobResult = Right(tJob);

    await tester.tap(find.text('Try Again'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(repository.getJobCalls, greaterThanOrEqualTo(2));
    expect(find.text('Google'), findsWidgets);
  });

  testWidgets('copies the application summary to the clipboard', (tester) async {
    String? copiedText;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copiedText =
            (call.arguments as Map<String, dynamic>)['text'] as String?;
      }
      return null;
    });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    await pumpScreen(tester);

    await tester.tap(find.byTooltip('Copy summary'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('Copied application summary'), findsOneWidget);
    expect(copiedText, 'Google · Flutter Engineer');
  });

  testWidgets('deletes the job only after confirmation', (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.byTooltip('Delete job'));
    await tester.pumpAndSettle();
    expect(find.text('Delete Job'), findsOneWidget);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(repository.deleteCalls, 0);

    await tester.tap(find.byTooltip('Delete job'));
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.text('Delete'),
      ),
    );
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(repository.deleteCalls, 1);
    expect(find.text('Jobs placeholder'), findsOneWidget);
  });

  group('Open URL action', () {
    const launcherChannel = MethodChannel('plugins.flutter.io/url_launcher');

    late List<String> launchedUrls;
    late bool launchResult;

    setUp(() {
      launchedUrls = [];
      launchResult = true;
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(launcherChannel, (call) async {
        if (call.method == 'launch') {
          launchedUrls.add((call.arguments as Map)['url'] as String);
          return launchResult;
        }
        // canLaunch and friends report success.
        return true;
      });
    });

    tearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(launcherChannel, null);
    });

    JobApplication jobWithUrl(String url) => JobApplication(
          id: 'job-1',
          companyName: 'Google',
          role: 'Flutter Engineer',
          status: ApplicationStatus.interview,
          appliedDate: DateTime(2026, 2, 3),
          notes: 'Recruiter asked for a portfolio link.',
          location: 'Remote',
          jobUrl: url,
        );

    Future<void> tapOpenUrl(WidgetTester tester) async {
      await tester.tap(find.text('Open URL'));
      await tester.pump();
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pump(const Duration(milliseconds: 300));
    }

    testWidgets('hands a web URL to the platform launcher', (tester) async {
      repository.getJobResult =
          Right(jobWithUrl('https://jobs.example.com/1'));

      await pumpScreen(tester);
      await tapOpenUrl(tester);

      expect(launchedUrls, ['https://jobs.example.com/1']);
      expect(find.text('Could not open URL'), findsNothing);
    });

    testWidgets('refuses non-web schemes before touching the launcher',
        (tester) async {
      repository.getJobResult = Right(jobWithUrl('javascript:alert(1)'));

      await pumpScreen(tester);
      await tapOpenUrl(tester);

      expect(launchedUrls, isEmpty);
      expect(find.text('Could not open URL'), findsOneWidget);
    });

    testWidgets('reports a launcher failure', (tester) async {
      launchResult = false;
      repository.getJobResult =
          Right(jobWithUrl('https://jobs.example.com/1'));

      await pumpScreen(tester);
      await tapOpenUrl(tester);

      expect(launchedUrls, ['https://jobs.example.com/1']);
      expect(find.text('Could not open URL'), findsOneWidget);
    });
  });
}