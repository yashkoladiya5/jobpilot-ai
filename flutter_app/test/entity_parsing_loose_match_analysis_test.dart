import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';

void main() {
  group('MatchResult.fromJson loose payload handling', () {
    test('accepts numeric strings but rejects non-numeric present scores', () {
      expect(
        MatchResult.fromJson({'matchScore': '87.5'}).matchScore,
        87.5,
      );
      expect(
        () => MatchResult.fromJson({'matchScore': 'not-a-number'}),
        throwsFormatException,
      );
      expect(
        () => MatchResult.fromJson({'matchScore': double.nan}),
        throwsFormatException,
      );
      expect(MatchResult.fromJson({'matchScore': null}).matchScore, 0);
      expect(MatchResult.fromJson(const {}).matchScore, 0);
    });

    test('trims and drops blank or non-string skill entries', () {
      final result = MatchResult.fromJson({
        'matchScore': 80,
        'matchedSkills': [' Dart ', '', 42, null, 'Flutter'],
        'missingSkills': 'not-a-list',
      });

      expect(result.matchedSkills, ['Dart', 'Flutter']);
      expect(result.missingSkills, isEmpty);
      expect(result.missingCount, 0);
    });
  });

  group('JobAnalysis.fromJson loose payload handling', () {
    test('parses malformed field types without throwing', () {
      final analysis = JobAnalysis.fromJson({
        'id': 123,
        'jobId': 7,
        'jobTitle': {'broken': true},
        'jobDescription': null,
        'analyzedAt': 'not-a-date',
        'resumeMatchScore': '91.5',
        'requiredSkills': ['  AWS ', '', 12, 'Docker'],
        'recommendedChanges': null,
        'experienceRequired': 5,
      });

      expect(analysis.id, '');
      expect(analysis.jobId, isNull);
      expect(analysis.jobTitle, isNull);
      expect(analysis.description, '');
      expect(analysis.displayTitle, 'Job Analysis');
      expect(analysis.matchScore, 91.5);
      expect(analysis.requiredSkills, ['AWS', 'Docker']);
      expect(analysis.recommendations, isEmpty);
      expect(analysis.experienceRequired, '');
      expect(analysis.hasExperienceInfo, isFalse);
    });

    test('collapses non-finite numeric scores to zero', () {
      expect(
        JobAnalysis.fromJson({'resumeMatchScore': double.infinity}).matchScore,
        0,
      );
      expect(
        JobAnalysis.fromJson({'resumeMatchScore': 'NaN'}).matchScore,
        0,
      );
    });
  });
}
