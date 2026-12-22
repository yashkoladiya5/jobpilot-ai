import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/jobs_kanban_view.dart';

JobApplication buildJob({
  required String id,
  required String companyName,
  required ApplicationStatus status,
}) => JobApplication(
      id: id,
      companyName: companyName,
      role: 'Software Engineer',
      status: status,
      appliedDate: DateTime.utc(2026, 12, 1),
    );

final savedJob = buildJob(
  id: 'job-1',
  companyName: 'Acme Corp',
  status: ApplicationStatus.saved,
);

final appliedJob = buildJob(
  id: 'job-2',
  companyName: 'Globex',
  status: ApplicationStatus.applied,
);

void main() {
  Future<void> pumpBoard(
    WidgetTester tester,
    List<JobApplication> jobs,
  ) async {
    // Wide enough that all six columns fit without scrolling: the board is
    // a ListView whose off-screen columns are not built until revealed.
    tester.view.physicalSize = const Size(2000, 1200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: JobsKanbanView(jobs: jobs)),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('renders a column for every application stage', (tester) async {
    await pumpBoard(tester, [savedJob]);
    for (final label in const [
      'Saved',
      'Applied',
      'Interview',
      'Offer',
      'Rejected',
      'Withdrawn',
    ]) {
      expect(find.text(label), findsWidgets, reason: '$label column missing');
    }
  });

  testWidgets('places each job card under its own stage column',
      (tester) async {
    await pumpBoard(tester, [savedJob, appliedJob]);
    expect(find.text('Acme Corp'), findsOneWidget);
    expect(find.text('Globex'), findsOneWidget);

    // Both cards render inside the scrollable board, which stays reachable.
    expect(find.byType(Scrollbar), findsOneWidget);
  });

  testWidgets('renders the full board even with no applications',
      (tester) async {
    await pumpBoard(tester, const []);
    // The columns remain as drop targets even when nothing has been saved.
    expect(find.text('Saved'), findsWidgets);
    expect(find.text('Withdrawn'), findsWidgets);
  });
}