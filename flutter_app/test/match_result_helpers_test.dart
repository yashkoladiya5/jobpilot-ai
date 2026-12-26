import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';

void main() {
  MatchResult build({
    List<String> matched = const [],
    List<String> missing = const [],
    // The API reports matchScore on a 0-100 scale.
    double score = 82,
  }) =>
      MatchResult(
        matchScore: score,
        matchedSkills: matched,
        missingSkills: missing,
        priorityImprovements: const ['Add metrics', 'Quantify impact', 'Tailor summary'],
        interviewRiskAreas: const [],
      );

  test('matchedCount and missingCount reflect the skill lists', () {
    final result = build(matched: ['Dart', 'Flutter'], missing: ['Go']);
    expect(result.matchedCount, 2);
    expect(result.missingCount, 1);
    expect(result.hasSkillGaps, isTrue);
  });

  test('isStrongMatch uses the clamped display score', () {
    expect(build().isStrongMatch, isTrue);
    expect(build(score: 150).isStrongMatch, isTrue);
    expect(build(score: 79).isStrongMatch, isFalse);
  });

  test('verdictLabel clamps out-of-range and non-finite scores', () {
    expect(build(score: double.nan).verdictLabel, 'Weak match');
    expect(build(score: 150).verdictLabel, 'Excellent match');
    expect(build(score: 80).verdictLabel, 'Excellent match');
    expect(build(score: 60).verdictLabel, 'Strong match');
  });

  test('topMissingSkills and topImprovements respect the limit', () {
    final result = build(missing: ['Go', 'Rust', 'Swift']);
    expect(result.topMissingSkills(2), ['Go', 'Rust']);
    expect(result.topImprovements(1), ['Add metrics']);
    expect(result.topMissingSkills(0), isEmpty);
  });
}
