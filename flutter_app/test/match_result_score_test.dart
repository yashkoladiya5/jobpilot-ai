import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';

MatchResult result(double score) => MatchResult(
      matchScore: score,
      matchedSkills: const [],
      missingSkills: const [],
      priorityImprovements: const [],
      interviewRiskAreas: const [],
    );

void main() {
  group('MatchResult displayScore', () {
    test('passes the API 0-100 score through unchanged', () {
      expect(result(85).displayScore, 85);
      expect(result(92.5).displayScore, 93);
      expect(result(0).displayScore, 0);
      expect(result(100).displayScore, 100);
    });

    test('clamps out-of-range scores', () {
      expect(result(150).displayScore, 100);
      expect(result(-5).displayScore, 0);
    });

    test('handles non-finite scores', () {
      expect(result(double.nan).displayScore, 0);
      expect(result(double.infinity).displayScore, 0);
    });
  });

  group('MatchResult verdictLabel', () {
    test('buckets the 0-100 score', () {
      expect(result(85).verdictLabel, 'Excellent match');
      expect(result(80).verdictLabel, 'Excellent match');
      expect(result(65).verdictLabel, 'Strong match');
      expect(result(60).verdictLabel, 'Strong match');
      expect(result(45).verdictLabel, 'Moderate match');
      expect(result(40).verdictLabel, 'Moderate match');
      expect(result(20).verdictLabel, 'Weak match');
      expect(result(0).verdictLabel, 'Weak match');
    });

    test('clamps rather than mislabelling high scores', () {
      expect(result(150).verdictLabel, 'Excellent match');
    });

    test('labels non-finite scores as weak', () {
      expect(result(double.nan).verdictLabel, 'Weak match');
    });
  });

  test('isStrongMatch uses the 0-100 display score', () {
    expect(result(85).isStrongMatch, isTrue);
    expect(result(79).isStrongMatch, isFalse);
  });
}