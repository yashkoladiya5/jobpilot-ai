import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';

void main() {
  // The API reports overallScore and categoryScores on a 0-100 scale.
  InterviewResult build() => InterviewResult(
        overallScore: 74,
        categoryScores: const {
          'communication': 90,
          'technical': 60,
          'problemSolving': 80,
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
    expect(result.averageCategoryScore, closeTo(76.67, 0.01));
  });

  test('summaryPreview stops at the first sentence', () {
    expect(build().summaryPreview, 'Solid performance overall.');
  });

  test('displayScore passes the 0-100 score through and clamps', () {
    expect(build().displayScore, 74);
    expect(
      InterviewResult(
        overallScore: 150,
        categoryScores: const {},
        strengths: const [],
        improvementAreas: const [],
        summary: '',
      ).displayScore,
      100,
    );
    expect(
      InterviewResult(
        overallScore: double.nan,
        categoryScores: const {},
        strengths: const [],
        improvementAreas: const [],
        summary: '',
      ).displayScore,
      0,
    );
  });

  test('verdictLabel buckets the 0-100 score', () {
    InterviewResult withScore(double score) => InterviewResult(
          overallScore: score,
          categoryScores: const {},
          strengths: const [],
          improvementAreas: const [],
          summary: '',
        );
    expect(withScore(85).verdictLabel, 'Outstanding');
    expect(withScore(70).verdictLabel, 'Strong performance');
    expect(withScore(50).verdictLabel, 'Promising');
    expect(withScore(20).verdictLabel, 'Needs practice');
  });

  test('passedCategoryRatio ignores non-finite category scores', () {
    final result = InterviewResult(
      overallScore: 50,
      categoryScores: const {'good': 90, 'broken': double.nan},
      strengths: const [],
      improvementAreas: const [],
      summary: '',
    );
    expect(result.passedCategoryRatio(), 1.0);
    expect(result.passedCategoryRatio(95), 0.0);
  });

  test('bestCategory and weakestCategory ignore non-finite scores', () {
    final result = InterviewResult(
      overallScore: 50,
      categoryScores: const {
        'broken': double.nan,
        'strong': 90,
        'weak': 30,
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
