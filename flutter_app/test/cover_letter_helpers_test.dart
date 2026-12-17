import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';

CoverLetter _letter({String status = 'COMPLETED', String body = ''}) => CoverLetter(
      id: 'c1',
      resumeId: 'r1',
      resumeFileName: '  ',
      jobDescription: 'We need a Flutter engineer.',
      tone: 'professional',
      coverLetterText: body,
      status: status,
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  test('status helpers classify failure and readiness', () {
    expect(_letter(status: 'failed').isFailed, isTrue);
    expect(_letter(status: 'COMPLETED').isReady, isTrue);
    expect(_letter(status: 'PENDING').isPending, isTrue);
  });

  test('displayResumeName falls back for blank names', () {
    expect(_letter().displayResumeName, 'Resume');
  });

  test('sentencePreview keeps at most two sentences', () {
    final letter = _letter(body: 'First sentence. Second sentence. Third.');
    expect(letter.sentencePreview, 'First sentence. Second sentence.');
  });

  test('previews clip by code point without splitting surrogate pairs', () {
    final longLine = '😀' * 90;
    expect(_letter(body: longLine).preview, '${'😀' * 80}…');
    final longText = '😀' * 130;
    expect(_letter(body: longText).sentencePreview, '${'😀' * 120}…');
  });

  test('copyWith replaces selected fields only', () {
    final updated = _letter().copyWith(status: 'FAILED', tone: 'friendly');
    expect(updated.status, 'FAILED');
    expect(updated.tone, 'friendly');
    expect(updated.id, 'c1');
  });
}
