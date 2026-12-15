import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';

CoverLetter _letter({String id = 'c1', String body = 'hello'}) => CoverLetter(
      id: id,
      resumeId: 'r1',
      resumeFileName: 'cv.pdf',
      jobDescription: 'desc',
      tone: 'professional',
      coverLetterText: body,
      status: 'COMPLETED',
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  test('equal field values compare equal with matching hashCodes', () {
    expect(_letter(), _letter());
    expect(_letter().hashCode, _letter().hashCode);
  });

  test('different ids or bodies are not equal', () {
    expect(_letter(), isNot(_letter(id: 'c2')));
    expect(_letter(), isNot(_letter(body: 'changed')));
  });
}
