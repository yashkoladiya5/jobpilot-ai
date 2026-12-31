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

final _jobs = <JobApplication>[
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

class _FakeJobRepository implements JobRepository {
  @override
  Future<Either<Failure, List<JobApplication>>> getJobs() async => Right(_jobs);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late JobBloc bloc;

  setUp(() {
    final repository = _FakeJobRepository();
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
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('applies typed search only after the debounce delay',
      (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField).first, 'Acme');
    await tester.pump(const Duration(milliseconds: 100));
    // Still inside the debounce window: both rows remain.
    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsNothing);
  });

  testWidgets('typing back to the applied query cancels the stale debounce',
      (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField).first, 'Acme');
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsNothing);

    // Schedule a different query, then return to the applied one before the
    // debounce fires. The stale callback must not filter the list to Globex.
    await tester.enterText(find.byType(TextField).first, 'Globex');
    await tester.pump(const Duration(milliseconds: 100));
    await tester.enterText(find.byType(TextField).first, 'Acme');
    await tester.pump(const Duration(milliseconds: 600));

    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsNothing);
    expect(find.text('No applications match your search'), findsNothing);
  });

  testWidgets('clearing the search cancels a pending debounce',
      (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField).first, 'Globex');
    await tester.pump(const Duration(milliseconds: 100));
    await tester.enterText(find.byType(TextField).first, '');
    await tester.pump(const Duration(milliseconds: 600));

    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsOneWidget);
  });

  testWidgets('status chip narrows the list and reset clears all filters',
      (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.widgetWithText(FilterChip, 'Applied'));
    await tester.pumpAndSettle();

    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsNothing);
    expect(find.text('1 application'), findsOneWidget);

    await tester.tap(find.text('Reset'));
    await tester.pumpAndSettle();

    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsOneWidget);
    expect(find.text('2 applications'), findsOneWidget);
  });

  testWidgets('searching with no matches shows the combined empty state',
      (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField).first, 'no-match');
    await tester.pump(const Duration(milliseconds: 400));

    expect(
      find.text('No applications match your search'),
      findsOneWidget,
    );
    expect(find.text('Reset filters'), findsOneWidget);
  });
}
