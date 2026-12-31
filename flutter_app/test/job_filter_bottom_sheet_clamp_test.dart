import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';

void main() {
  late JobFilterOptions? applied;

  Future<void> openSheet(
    WidgetTester tester, {
    JobFilterOptions initial = const JobFilterOptions(),
  }) async {
    applied = null;
    tester.view.physicalSize = const Size(1200, 2600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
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
      ),
    );
    await tester.tap(find.text('open filters'));
    await tester.pumpAndSettle();
  }

  testWidgets('clamps a negative or NaN salary to Any salary', (tester) async {
    await openSheet(
      tester,
      initial: const JobFilterOptions(minSalary: double.nan),
    );

    expect(find.text('Any salary'), findsOneWidget);
    expect(find.text('Apply Filters'), findsOneWidget);

    await tester.ensureVisible(find.text('Apply Filters'));
    await tester.tap(find.text('Apply Filters'));
    await tester.pumpAndSettle();

    expect(applied!.minSalary, 0);
  });

  testWidgets('snaps an unsupported salary to the nearest slider step',
      (tester) async {
    await openSheet(
      tester,
      initial: const JobFilterOptions(minSalary: 7),
    );

    expect(find.text('\$10k+/yr'), findsOneWidget);
    expect(find.text('Apply 1 Filter'), findsOneWidget);
  });

  testWidgets('caps an oversized salary at the slider maximum', (tester) async {
    await openSheet(
      tester,
      initial: const JobFilterOptions(minSalary: 999),
    );

    expect(find.text('\$250k+/yr'), findsOneWidget);
    expect(find.text('Apply 1 Filter'), findsOneWidget);
  });

  testWidgets('normalizes unknown stored location and date values',
      (tester) async {
    await openSheet(
      tester,
      initial: const JobFilterOptions(
        locationType: 'moon-base',
        dateRange: 'forever',
      ),
    );

    expect(find.text('Apply Filters'), findsOneWidget);

    await tester.ensureVisible(find.text('Apply Filters'));
    await tester.tap(find.text('Apply Filters'));
    await tester.pumpAndSettle();

    expect(applied!.locationType, 'all');
    expect(applied!.dateRange, 'all');
  });

  testWidgets('pluralizes the apply label and clears additions', (tester) async {
    await openSheet(tester);

    await tester.ensureVisible(find.byType(Switch).first);
    await tester.tap(find.byType(Switch).first);
    await tester.pump();
    await tester.tap(find.byType(Switch).last);
    await tester.pump();
    expect(find.text('Apply 2 Filters'), findsOneWidget);

    await tester.tap(find.text('Clear all'));
    await tester.pump();
    expect(find.text('Apply Filters'), findsOneWidget);

    await tester.tap(find.byType(Switch).first);
    await tester.pump();
    await tester.ensureVisible(find.text('Apply 1 Filter'));
    await tester.tap(find.text('Apply 1 Filter'));
    await tester.pumpAndSettle();

    expect(applied!.favoritesOnly, isTrue);
    expect(applied!.withNotesOnly, isFalse);
  });
}
