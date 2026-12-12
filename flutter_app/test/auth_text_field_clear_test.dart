import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/widgets/auth_text_field.dart';

void main() {
  testWidgets('AuthTextField forwards errorText to the field', (tester) async {
    final controller = TextEditingController();
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AuthTextField(
            controller: controller,
            label: 'Email',
            hint: 'you@example.com',
            errorText: 'Email is required',
          ),
        ),
      ),
    );

    expect(find.text('Email is required'), findsOneWidget);
    controller.dispose();
  });

  testWidgets('clear button empties the field and reports the change',
      (tester) async {
    final controller = TextEditingController(text: 'draft@example.com');
    String? changed;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AuthTextField(
            controller: controller,
            label: 'Email',
            hint: 'you@example.com',
            showClearButton: true,
            onChanged: (value) => changed = value,
          ),
        ),
      ),
    );

    expect(find.text('draft@example.com'), findsOneWidget);
    await tester.tap(find.byTooltip('Clear'));
    await tester.pump();

    expect(controller.text, isEmpty);
    expect(changed, '');
    controller.dispose();
  });

  testWidgets('clear button coexists with a custom suffix icon',
      (tester) async {
    final controller = TextEditingController(text: 'secret');
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AuthTextField(
            controller: controller,
            label: 'Password',
            hint: 'password',
            obscureText: true,
            showClearButton: true,
            suffixIcon: const Icon(Icons.visibility_outlined),
          ),
        ),
      ),
    );

    expect(find.byTooltip('Clear'), findsOneWidget);
    expect(find.byIcon(Icons.visibility_outlined), findsOneWidget);
    controller.dispose();
  });
}
