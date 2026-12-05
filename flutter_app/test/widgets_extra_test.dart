import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/loading_overlay.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';
import 'package:jobpilot_ai/presentation/widgets/stats_card.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

Widget wrap(Widget child) => MaterialApp(home: Scaffold(body: child));

void main() {
  testWidgets('EmptyState compact mode shrinks the illustration', (tester) async {
    await tester.pumpWidget(wrap(const EmptyState(
      icon: Icons.inbox,
      message: 'Nothing here',
      compact: true,
    )));

    final icon = tester.widget<Icon>(find.byType(Icon));
    expect(icon.size, 40);
    expect(find.text('Nothing here'), findsOneWidget);
  });

  testWidgets('StatsCard renders the optional trend delta', (tester) async {
    await tester.pumpWidget(wrap(const StatsCard(
      icon: Icons.work_outline,
      iconBackgroundColor: Colors.blue,
      number: '12',
      label: 'Applications',
      delta: '+3 this week',
    )));

    expect(find.text('+3 this week'), findsOneWidget);
    expect(find.byIcon(Icons.trending_up_rounded), findsOneWidget);
  });

  testWidgets('StatusChip exposes a tooltip description', (tester) async {
    await tester.pumpWidget(wrap(
      const StatusChip(status: ApplicationStatus.applied),
    ));

    expect(
      find.byTooltip('Application submitted and awaiting a response'),
      findsOneWidget,
    );
    expect(find.text('Applied'), findsOneWidget);
  });

  testWidgets('ErrorDisplay.timeout shows a retry action', (tester) async {
    await tester.pumpWidget(wrap(ErrorDisplay.timeout(onRetry: () {})));

    expect(find.text('Request timed out'), findsOneWidget);
    expect(find.text('Try Again'), findsOneWidget);
  });

  testWidgets('LoadingOverlay shows animated message while loading', (tester) async {
    await tester.pumpWidget(wrap(const LoadingOverlay(
      isLoading: true,
      message: 'Syncing data',
      child: SizedBox.shrink(),
    )));

    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('Syncing data'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
  });

  testWidgets('ShimmerPlaceholder named constructors set dimensions', (tester) async {
    await tester.pumpWidget(wrap(const Column(
      children: [
        ShimmerPlaceholder.line(width: 100),
        ShimmerPlaceholder.circle(size: 24),
      ],
    )));

    final placeholders = tester
        .widgetList<ShimmerPlaceholder>(find.byType(ShimmerPlaceholder))
        .toList();
    expect(placeholders[0].width, 100);
    expect(placeholders[0].height, 14);
    expect(placeholders[1].width, 24);
    expect(placeholders[1].height, 24);
    expect(placeholders[1].shape, BoxShape.circle);
  });
}
