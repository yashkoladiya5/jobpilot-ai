import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/presentation/widgets/resume_card.dart';

Resume _resume({
  String fileName = 'resume.pdf',
  String? mimeType = 'application/pdf',
}) =>
    Resume(
      id: 'r1',
      userId: 'u1',
      fileName: fileName,
      filePath: '/tmp/$fileName',
      mimeType: mimeType,
    );

void main() {
  group('ResumeCard.isAnalyzable', () {
    test('rejects an explicit disallowed MIME type even with a supported name',
        () {
      expect(
        ResumeCard.isAnalyzable(
          _resume(mimeType: 'image/png'),
        ),
        isFalse,
      );
      expect(
        ResumeCard.isAnalyzable(
          _resume(fileName: 'resume.docx', mimeType: 'application/zip'),
        ),
        isFalse,
      );
    });

    test('accepts allowed MIME types regardless of the file extension', () {
      expect(
        ResumeCard.isAnalyzable(
          _resume(fileName: 'resume.bin', mimeType: 'Application/PDF; charset=utf-8'),
        ),
        isTrue,
      );
      expect(
        ResumeCard.isAnalyzable(
          _resume(
            fileName: 'resume',
            mimeType:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ),
        ),
        isTrue,
      );
    });

    test('falls back to the extension for missing or generic MIME types', () {
      expect(
        ResumeCard.isAnalyzable(
          _resume(fileName: 'resume.TXT', mimeType: null),
        ),
        isTrue,
      );
      expect(
        ResumeCard.isAnalyzable(
          _resume(fileName: 'resume.docx', mimeType: 'application/octet-stream'),
        ),
        isTrue,
      );
      expect(
        ResumeCard.isAnalyzable(
          _resume(fileName: 'resume.png', mimeType: '   '),
        ),
        isFalse,
      );
    });
  });

  testWidgets('hidden dotfiles get no fabricated extension label',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ResumeCard(
            resume: _resume(fileName: '.pdf', mimeType: null),
          ),
        ),
      ),
    );

    expect(find.textContaining('PDF'), findsNothing);
    expect(find.text('File type unavailable for analysis'), findsOneWidget);
  });

  testWidgets('falls back to the entity extension for generic MIME types',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ResumeCard(
            resume: _resume(
              fileName: 'resume.DOCX',
              mimeType: 'application/octet-stream',
            ),
          ),
        ),
      ),
    );

    expect(find.text('DOCX'), findsOneWidget);
  });

  testWidgets('only renders action buttons that have handlers',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ResumeCard(
            resume: _resume(),
            onDelete: () {},
          ),
        ),
      ),
    );

    expect(find.byIcon(Icons.delete_outline), findsOneWidget);
    expect(find.byIcon(Icons.star_border), findsNothing);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ResumeCard(
            resume: _resume(),
          ),
        ),
      ),
    );

    expect(find.byType(IconButton), findsNothing);
  });
}
