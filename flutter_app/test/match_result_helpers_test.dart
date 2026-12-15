import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';

void main() {
  MatchResult build({List<String> matched = const [], List<String> missing = const []}) =>
      MatchResult(
        matchScore: 0.82,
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
  });

  test('topMissingSkills and topImprovements respect the limit', () {
    final result = build(missing: ['Go', 'Rust', 'Swift']);
    expect(result.topMissingSkills(2), ['Go', 'Rust']);
    expect(result.topImprovements(1), ['Add metrics']);
    expect(result.topMissingSkills(0), isEmpty);
  });
}
