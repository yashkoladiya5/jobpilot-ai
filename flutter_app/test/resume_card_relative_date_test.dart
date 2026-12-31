import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/presentation/widgets/resume_card.dart';

Resume _resume({DateTime? createdAt, int? fileSize, String? mimeType}) =>
    Resume(
      id: 'r1',
      userId: 'u1',
      fileName: 'resume.pdf',
      filePath: '/tmp/resume.pdf',
      fileSize: fileSize,
      mimeType: mimeType ?? 'application/pdf',
      createdAt: createdAt,
    );

Future<void> _pumpCard(WidgetTester tester, Resume resume) async {
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(body: ResumeCard(resume: resume)),
    ),
  );
}

void main() {
  testWidgets('future timestamps render as just uploaded', (tester) async {
    await _pumpCard(
      tester,
      _resume(createdAt: DateTime.now().add(const Duration(hours: 3))),
    );

    expect(find.textContaining('Uploaded just now'), findsOneWidget);
  });

  testWidgets('uploads within the day render hours ago', (tester) async {
    await _pumpCard(
      tester,
      _resume(
        createdAt: DateTime.now().subtract(
          const Duration(hours: 2, minutes: 5),
        ),
      ),
    );

    expect(find.textContaining('Uploaded 2h ago'), findsOneWidget);
  });

  testWidgets('uploads within the month render days ago', (tester) async {
    await _pumpCard(
      tester,
      _resume(
        createdAt: DateTime.now().subtract(
          const Duration(days: 3, hours: 1),
        ),
      ),
    );

    expect(find.textContaining('Uploaded 3d ago'), findsOneWidget);
  });

  testWidgets('older uploads render an absolute date', (tester) async {
    final createdAt = DateTime(2025, 1, 15);
    await _pumpCard(tester, _resume(createdAt: createdAt));

    final expected = DateFormat('MMM dd, yyyy').format(createdAt);
    expect(find.textContaining(expected), findsOneWidget);
  });

  testWidgets('unknown sizes are omitted from the subtitle', (tester) async {
    await _pumpCard(
      tester,
      _resume(createdAt: DateTime(2025, 1, 15)),
    );

    expect(find.textContaining('Unknown Size'), findsNothing);
    expect(find.textContaining('KB'), findsNothing);
    expect(find.textContaining('MB'), findsNothing);
  });
}
