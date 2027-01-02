import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';

void main() {
  group('ResumeAnalysis.fromJson loose payloads', () {
    test('parses string scores and tolerates malformed nested resume data', () {
      final analysis = ResumeAnalysis.fromJson({
        'id': 12,
        'resumeId': null,
        'resume': 'not-a-map',
        'atsScore': '87.9',
        'strengths': ['  Clear ', '', 7, 'Impactful'],
        'weaknesses': 'broken',
        'createdAt': 'not-a-date',
      });

      expect(analysis.id, '');
      expect(analysis.resumeId, '');
      expect(analysis.resumeFileName, '');
      expect(analysis.atsScore, 87);
      expect(analysis.strengths, ['Clear', 'Impactful']);
      expect(analysis.weaknesses, isEmpty);
      expect(analysis.displayName, 'Resume');
    });

    test('uses a nested resume map fileName when the top-level name is absent', () {
      final analysis = ResumeAnalysis.fromJson({
        'resume': <dynamic, dynamic>{'fileName': 42, 'other': 'x'},
        'atsScore': 'not-a-number',
      });
      expect(analysis.resumeFileName, '');
      expect(analysis.atsScore, 0);

      final withName = ResumeAnalysis.fromJson({
        'resume': <dynamic, dynamic>{'fileName': 'cv.pdf'},
      });
      expect(withName.resumeFileName, 'cv.pdf');
    });
  });

  group('CoverLetter.fromJson loose payloads', () {
    test('defaults malformed fields instead of throwing', () {
      final letter = CoverLetter.fromJson({
        'id': 99,
        'resume': 'broken',
        'resumeFileName': 123,
        'jobId': 7,
        'tone': 5,
        'status': null,
        'coverLetterText': {'body': 'text'},
        'createdAt': 12345,
      });

      expect(letter.id, '');
      expect(letter.resumeId, '');
      expect(letter.resumeFileName, '');
      expect(letter.jobId, isNull);
      expect(letter.tone, 'professional');
      expect(letter.status, 'COMPLETED');
      expect(letter.coverLetterText, '');
      expect(letter.hasBody, isFalse);
    });

    test('reads nested resume fileName and preserves valid strings', () {
      final letter = CoverLetter.fromJson({
        'id': 'cl-1',
        'resume': <dynamic, dynamic>{'fileName': 'resume.pdf'},
        'jobId': 'job-2',
        'tone': 'friendly',
        'status': 'PENDING',
        'coverLetterText': 'Hello team.',
      });

      expect(letter.id, 'cl-1');
      expect(letter.resumeFileName, 'resume.pdf');
      expect(letter.jobId, 'job-2');
      expect(letter.tone, 'friendly');
      expect(letter.status, 'PENDING');
      expect(letter.isPending, isTrue);
    });
  });
}
