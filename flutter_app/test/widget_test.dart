import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';
import 'package:jobpilot_ai/presentation/widgets/stats_card.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

Widget wrap(Widget child, {Brightness brightness = Brightness.light}) =>
    MaterialApp(
      theme: ThemeData(brightness: brightness),
      home: Scaffold(body: child),
    );

void main() {
  group('EmptyState presets', () {
    testWidgets('noAnalyses shows its message', (tester) async {
      await tester.pumpWidget(wrap(EmptyState.noAnalyses()));
      expect(find.text('No analyses yet'), findsOneWidget);
    });

    testWidgets('noMatches exposes the start action', (tester) async {
      var tapped = false;
      await tester.pumpWidget(
        wrap(EmptyState.noMatches(onStart: () => tapped = true)),
      );
      await tester.tap(find.text('Match a Resume'));
      expect(tapped, isTrue);
    });

    testWidgets('noJobsFound labels the clear action', (tester) async {
      await tester.pumpWidget(
        wrap(EmptyState.noJobsFound(onClearFilters: () {})),
      );
      expect(find.text('Clear Filters'), findsOneWidget);
    });
  });

  group('ErrorDisplay factories', () {
    testWidgets('aiUnavailable renders a retry affordance', (tester) async {
      await tester.pumpWidget(
        wrap(ErrorDisplay.aiUnavailable(onRetry: () {})),
      );
      expect(find.text('AI is taking a break'), findsOneWidget);
      expect(find.text('Try Again'), findsOneWidget);
    });

    testWidgets('rateLimited explains waiting before retry', (tester) async {
      await tester.pumpWidget(wrap(ErrorDisplay.rateLimited()));
      expect(find.text('Too many requests'), findsOneWidget);
    });

    testWidgets('validation prefers the provided message', (tester) async {
      await tester.pumpWidget(
        wrap(ErrorDisplay.validation(message: 'Fix the salary field')),
      );
      expect(find.text('Fix the salary field'), findsOneWidget);
    });
  });

  group('StatusChip dense mode', () {
    testWidgets('renders label and icon in dense mode', (tester) async {
      await tester.pumpWidget(
        wrap(const StatusChip(status: ApplicationStatus.interview, dense: true)),
      );
      expect(find.text('Interview'), findsOneWidget);
      expect(find.byIcon(Icons.record_voice_over_outlined), findsOneWidget);
    });
  });

  group('StatsCard loading', () {
    testWidgets('shows placeholder blocks instead of values', (tester) async {
      await tester.pumpWidget(
        wrap(
          const StatsCard(
            icon: Icons.work,
            iconBackgroundColor: Colors.blue,
            number: '99',
            label: 'Total',
            isLoading: true,
          ),
        ),
      );
      expect(find.byType(ShimmerPlaceholder), findsWidgets);
      expect(find.text('99'), findsNothing);
    });
  });

  group('ShimmerPlaceholder.lines', () {
    testWidgets('builds the requested number of lines', (tester) async {
      await tester.pumpWidget(
        wrap(ShimmerPlaceholder.lines(count: 4)),
      );
      expect(find.byType(ShimmerPlaceholder), findsNWidgets(4));
    });
  });
}
