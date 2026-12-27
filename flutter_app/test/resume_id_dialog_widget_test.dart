import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/resume_id_dialog.dart';

void main() {
  Future<String?>? pendingResult;

  setUp(() {
    pendingResult = null;
  });

  Future<void> pumpHost(
    WidgetTester tester, {
    String? initialValue,
    String title = 'Enter Resume ID',
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () {
                pendingResult = showResumeIdDialog(
                  context,
                  title: title,
                  initialValue: initialValue,
                );
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
  }

  testWidgets('returns the trimmed id when Attach is tapped', (tester) async {
    await pumpHost(tester);

    await tester.enterText(find.byType(TextFormField), '  resume-42  ');
    await tester.tap(find.text('Attach'));
    await tester.pumpAndSettle();

    expect(await pendingResult, 'resume-42');
  });

  testWidgets('cancel returns null and closes the dialog', (tester) async {
    await pumpHost(tester);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(await pendingResult, isNull);
    expect(find.byType(AlertDialog), findsNothing);
  });

  testWidgets('blank input surfaces the required error and keeps the dialog open',
      (tester) async {
    await pumpHost(tester);

    await tester.tap(find.text('Attach'));
    await tester.pumpAndSettle();

    expect(find.text('ID is required'), findsOneWidget);
    expect(find.byType(AlertDialog), findsOneWidget);
  });

  testWidgets('ids containing spaces are rejected inline', (tester) async {
    await pumpHost(tester);

    await tester.enterText(find.byType(TextFormField), 'my resume');
    await tester.pump();

    expect(find.text('ID must not contain spaces'), findsOneWidget);

    await tester.tap(find.text('Attach'));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsOneWidget);
  });

  testWidgets('prefills an initial value for replacement', (tester) async {
    await pumpHost(tester, initialValue: 'old-resume-id');

    final field = tester.widget<TextFormField>(find.byType(TextFormField));
    expect(field.controller?.text, 'old-resume-id');
  });

  testWidgets('shows the provided title', (tester) async {
    await pumpHost(tester, title: 'Replace Resume ID');

    expect(find.text('Replace Resume ID'), findsOneWidget);
  });

  testWidgets('submits via the keyboard done action', (tester) async {
    await pumpHost(tester);

    await tester.enterText(find.byType(TextFormField), 'resume-7');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();

    expect(await pendingResult, 'resume-7');
  });
}