import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';

JobAnalysis _analysis({
  List<String> required = const [],
  List<String> preferred = const [],
  List<String> missing = const [],
  double score = 0,
}) =>
    JobAnalysis(
      id: 'a1',
      description: 'desc',
      analyzedAt: DateTime.utc(2026, 1, 1),
      requiredSkills: required,
      preferredSkills: preferred,
      experienceRequired: '3 years',
      missingSkills: missing,
      matchScore: score,
      recommendations: const ['Tailor summary', 'Add metrics', 'Highlight lead work'],
    );

void main() {
  test('requirementCoverage counts only uncovered required skills', () {
    final analysis = _analysis(
      required: ['Dart', 'Flutter', 'SQL'],
      missing: ['SQL'],
    );
    expect(analysis.requirementCoverage, closeTo(2 / 3, 0.001));
  });

  test('requirementCoverage matches missing skills case-insensitively', () {
    final analysis = _analysis(
      required: ['Dart', 'Flutter', 'SQL'],
      missing: [' sql '],
    );
    expect(analysis.requirementCoverage, closeTo(2 / 3, 0.001));
  });

  test('requirementCoverage is null without required skills', () {
    expect(_analysis().requirementCoverage, isNull);
  });

  test('isStrongMatch and topRecommendations behave predictably', () {
    final strong = _analysis(score: 85);
    expect(strong.isStrongMatch, isTrue);
    expect(strong.topRecommendations(2), ['Tailor summary', 'Add metrics']);
    expect(strong.topRecommendations(0), isEmpty);
  });

  test('hasExperienceInfo reflects the experience field', () {
    expect(_analysis().hasExperienceInfo, isTrue);
  });
}
