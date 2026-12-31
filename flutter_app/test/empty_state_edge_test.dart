import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';

Widget _wrap(Widget child) => MaterialApp(home: Scaffold(body: child));

void main() {
  group('EmptyState named constructors', () {
    testWidgets('noConnection shows retry only when a callback is provided',
        (tester) async {
      var retries = 0;
      await tester.pumpWidget(
        _wrap(EmptyState.noConnection(onRetry: () => retries++)),
      );
      expect(find.text('No internet connection'), findsOneWidget);
      expect(find.byIcon(Icons.wifi_off_rounded), findsOneWidget);
      await tester.tap(find.text('Retry'));
      expect(retries, 1);

      await tester.pumpWidget(_wrap(EmptyState.noConnection()));
      expect(find.text('Retry'), findsNothing);
      expect(find.bySubtype<ElevatedButton>(), findsNothing);
    });

    testWidgets('searchNoResults reflects the query when present',
        (tester) async {
      await tester.pumpWidget(
        _wrap(EmptyState.searchNoResults(query: 'flutter')),
      );
      expect(
        find.text('We could not find anything matching "flutter"'),
        findsOneWidget,
      );

      await tester.pumpWidget(_wrap(EmptyState.searchNoResults()));
      expect(find.text('Try refining your search keywords'), findsOneWidget);
    });

    testWidgets('generic uses default and custom messages', (tester) async {
      await tester.pumpWidget(_wrap(EmptyState.generic()));
      expect(find.text('Nothing to see here'), findsOneWidget);

      await tester.pumpWidget(_wrap(EmptyState.generic(message: 'Custom')));
      expect(find.text('Custom'), findsOneWidget);
      expect(find.text('Check back later for updates'), findsOneWidget);
    });

    testWidgets('unauthorized exposes login action only with callback',
        (tester) async {
      await tester.pumpWidget(
        _wrap(EmptyState.unauthorized(onLogin: () {})),
      );
      expect(find.text('Access Denied'), findsOneWidget);
      expect(find.text('Log In'), findsOneWidget);
      expect(find.byIcon(Icons.login), findsOneWidget);

      await tester.pumpWidget(_wrap(EmptyState.unauthorized()));
      expect(find.text('Log In'), findsNothing);
    });

    testWidgets('all vault constructors render copy and callbacks',
        (tester) async {
      final constructors = <EmptyState, String>{
        EmptyState.noResumes(onUpload: () {}): 'No resumes yet',
        EmptyState.noApplications(onAdd: () {}): 'No applications tracked',
        EmptyState.noCoverLetters(onCreate: () {}): 'No cover letters yet',
        EmptyState.noInterviews(onStart: () {}): 'No interview sessions',
        EmptyState.noAnalyses(onAnalyze: () {}): 'No analyses yet',
        EmptyState.noMatches(onStart: () {}): 'No matches run yet',
        EmptyState.noJobsFound(onClearFilters: () {}):
            'No jobs match these filters',
      };

      for (final entry in constructors.entries) {
        await tester.pumpWidget(_wrap(entry.key));
        expect(find.text(entry.value), findsOneWidget);
        expect(find.bySubtype<ElevatedButton>(), findsOneWidget);
      }

      // Without callbacks none of them should render an action button.
      await tester.pumpWidget(
        _wrap(
          ListView(
            children: [
              EmptyState.noResumes(),
              EmptyState.noApplications(),
              EmptyState.noCoverLetters(),
              EmptyState.noInterviews(),
              EmptyState.noAnalyses(),
              EmptyState.noMatches(),
              EmptyState.noJobsFound(),
            ],
          ),
        ),
      );
      expect(find.bySubtype<ElevatedButton>(), findsNothing);
    });
  });

  group('secondary action', () {
    testWidgets('text-only secondary action fires its callback',
        (tester) async {
      var secondaryTaps = 0;
      await tester.pumpWidget(
        _wrap(
          EmptyState(
            icon: Icons.info_outline,
            message: 'Nothing here',
            secondaryActionLabel: 'Learn more',
            onSecondaryAction: () => secondaryTaps++,
          ),
        ),
      );

      expect(find.bySubtype<ElevatedButton>(), findsNothing);
      expect(find.byType(TextButton), findsOneWidget);
      await tester.tap(find.text('Learn more'));
      expect(secondaryTaps, 1);
    });

    testWidgets('icon secondary action renders its icon beside the primary',
        (tester) async {
      var primaryTaps = 0;
      var secondaryTaps = 0;
      await tester.pumpWidget(
        _wrap(
          EmptyState(
            icon: Icons.info_outline,
            message: 'Nothing here',
            actionLabel: 'Primary',
            actionIcon: Icons.star,
            onAction: () => primaryTaps++,
            secondaryActionLabel: 'Secondary',
            secondaryActionIcon: Icons.help_outline,
            onSecondaryAction: () => secondaryTaps++,
          ),
        ),
      );

      expect(find.byIcon(Icons.star), findsOneWidget);
      expect(find.byIcon(Icons.help_outline), findsOneWidget);
      await tester.tap(find.text('Primary'));
      await tester.tap(find.text('Secondary'));
      expect(primaryTaps, 1);
      expect(secondaryTaps, 1);
    });

    testWidgets('hides an action whose label has no callback', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: EmptyState(
              icon: Icons.info_outline,
              message: 'Nothing here',
              actionLabel: 'Disabled',
              secondaryActionLabel: 'Also disabled',
            ),
          ),
        ),
      );

      expect(find.text('Disabled'), findsNothing);
      expect(find.text('Also disabled'), findsNothing);
      expect(find.bySubtype<ElevatedButton>(), findsNothing);
      expect(find.byType(TextButton), findsNothing);
    });
  });
}
