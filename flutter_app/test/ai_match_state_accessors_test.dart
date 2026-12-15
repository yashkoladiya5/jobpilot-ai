import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';

void main() {
  final result = MatchResult(
    matchScore: 0.7,
    matchedSkills: const ['Dart'],
    missingSkills: const ['Go'],
    priorityImprovements: const [],
    interviewRiskAreas: const [],
  );

  test('resultOrNull exposes the loaded result only', () {
    expect(AiMatchLoaded(result).resultOrNull, same(result));
    expect(AiMatchInitial().resultOrNull, isNull);
    expect(AiMatchMatching().resultOrNull, isNull);
  });

  test('canRetry is true only for errors', () {
    expect(AiMatchError('boom').canRetry, isTrue);
    expect(AiMatchLoaded(result).canRetry, isFalse);
  });
}
