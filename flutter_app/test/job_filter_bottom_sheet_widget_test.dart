import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';

void main() {
  late JobFilterOptions? applied;

  /// Opens the sheet the same way the jobs screen does and settles the
  /// entrance animation before returning. The viewport is stretched tall so
  /// the status chips and the apply button are all reachable without
  /// scrolling (the sheet itself is scrollable, not clipped).
  Future<void> openSheet(
    WidgetTester tester, {
    JobFilterOptions initial = const JobFilterOptions(),
  }) async {
    applied = null;
    tester.view.physicalSize = const Size(1200, 2600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(
        body: Builder(
          builder: (context) => TextButton(
            onPressed: () {
              showModalBottomSheet<void>(
                context: context,
                isScrollControlled: true,
                builder: (_) => JobFilterBottomSheet(
                  initialFilters: initial,
                  onApply: (options) => applied = options,
                ),
              );
            },
            child: const Text('open filters'),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('open filters'));
    await tester.pumpAndSettle();
    // Scroll each target into view before tapping: the sheet is a scroll
    // view and the default test viewport can clip the lower sections.
    await tester.ensureVisible(find.text('Applied'));
  }

  testWidgets('tapping a status chip updates the apply label and payload',
      (tester) async {
    await openSheet(tester);
    expect(find.text('Apply Filters'), findsOneWidget);

    await tester.tap(find.text('Applied'));
    await tester.pump();
    expect(find.text('Apply 1 Filter'), findsOneWidget);

    await tester.ensureVisible(find.text('Apply 1 Filter'));
    await tester.tap(find.text('Apply 1 Filter'));
    await tester.pumpAndSettle();

    expect(applied, isNotNull);
    expect(applied!.statuses, contains(ApplicationStatus.applied));
  });

  testWidgets('location choice chip is included in the applied payload',
      (tester) async {
    await openSheet(tester);
    await tester.ensureVisible(find.text('Remote'));
    await tester.tap(find.text('Remote'));
    await tester.pump();
    await tester.ensureVisible(find.text('Apply 1 Filter'));
    await tester.tap(find.text('Apply 1 Filter'));
    await tester.pumpAndSettle();
    expect(applied!.locationType, 'remote');
  });

  testWidgets('favorites switch is included in the applied payload',
      (tester) async {
    await openSheet(tester);
    await tester.ensureVisible(find.byType(Switch).first);
    await tester.tap(find.byType(Switch).first);
    await tester.pump();
    await tester.ensureVisible(find.text('Apply 1 Filter'));
    await tester.tap(find.text('Apply 1 Filter'));
    await tester.pumpAndSettle();
    expect(applied!.favoritesOnly, isTrue);
  });

  testWidgets('initial filters pre-select chips and count them', (tester) async {
    await openSheet(
      tester,
      initial: const JobFilterOptions(
        statuses: {ApplicationStatus.interview},
        locationType: 'hybrid',
      ),
    );
    // Two active filters: one status plus one location.
    expect(find.text('Apply 2 Filters'), findsOneWidget);
  });

  testWidgets('Reset All clears selections back to the neutral label',
      (tester) async {
    await openSheet(tester);
    await tester.tap(find.text('Applied'));
    await tester.pump();
    expect(find.text('Apply 1 Filter'), findsOneWidget);

    await tester.tap(find.text('Reset All'));
    await tester.pump();
    expect(find.text('Apply Filters'), findsOneWidget);
  });
}