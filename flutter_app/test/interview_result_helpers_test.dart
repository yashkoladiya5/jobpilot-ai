import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';

void main() {
  InterviewResult build() => InterviewResult(
        overallScore: 0.74,
        categoryScores: const {
          'communication': 0.9,
          'technical': 0.6,
          'problemSolving': 0.8,
        },
        strengths: const ['Clear structure'],
        improvementAreas: const ['Add metrics'],
        summary: 'Solid performance overall. Keep practicing.',
      );

  test('rankedCategories sorts best to worst', () {
    final ranked = build().rankedCategories;
    expect(ranked.first.key, 'communication');
    expect(ranked.last.key, 'technical');
  });

  test('averageCategoryScore and categoryCount summarize scores', () {
    final result = build();
    expect(result.categoryCount, 3);
    expect(result.averageCategoryScore, closeTo(0.7666, 0.001));
  });

  test('summaryPreview stops at the first sentence', () {
    expect(build().summaryPreview, 'Solid performance overall.');
  });

  test('passedCategoryRatio ignores non-finite category scores', () {
    final result = InterviewResult(
      overallScore: 0.5,
      categoryScores: const {'good': 0.9, 'broken': double.nan},
      strengths: const [],
      improvementAreas: const [],
      summary: '',
    );
    expect(result.passedCategoryRatio(), 1.0);
    expect(result.passedCategoryRatio(0.95), 0.0);
  });

  test('bestCategory and weakestCategory ignore non-finite scores', () {
    final result = InterviewResult(
      overallScore: 0.5,
      categoryScores: const {
        'broken': double.nan,
        'strong': 0.9,
        'weak': 0.3,
      },
      strengths: const [],
      improvementAreas: const [],
      summary: '',
    );
    expect(result.bestCategory?.key, 'strong');
    expect(result.weakestCategory?.key, 'weak');
  });

  test('summaryPreview clips by code point without splitting surrogate pairs', () {
    final result = InterviewResult(
      overallScore: 0.5,
      categoryScores: const {},
      strengths: const [],
      improvementAreas: const [],
      summary: '😀' * 130,
    );
    expect(result.summaryPreview, '${'😀' * 120}…');
  });
}
