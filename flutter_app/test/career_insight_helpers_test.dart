import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';

void main() {
  CareerInsight build(List<CareerHistoryPoint> history) => CareerInsight(
        careerScore: 70,
        interviewReadiness: 60,
        resumeStrength: 80,
        jobMatchQuality: 75,
        applicationSuccessRate: 50,
        skillGaps: const ['System design'],
        recommendations: const ['Practice mock interviews'],
        history: history,
      );

  test('sortedHistory and latestPoint order points by date', () {
    final older = CareerHistoryPoint(
      date: DateTime.utc(2026, 1, 1),
      score: 60,
      label: 'Jan',
    );
    final newer = CareerHistoryPoint(
      date: DateTime.utc(2026, 2, 1),
      score: 68,
      label: 'Feb',
    );
    final insight = build([newer, older]);
    expect(insight.sortedHistory.first.label, 'Jan');
    expect(insight.latestPoint?.label, 'Feb');
    expect(insight.trendArrow, '▲');
  });

  test('trend helpers handle empty history', () {
    final insight = build(const []);
    expect(insight.latestPoint, isNull);
    expect(insight.trendArrow, '→');
    expect(insight.trendLabel, 'Not enough history');
  });

  test('hasRecommendations reflects the list', () {
    expect(build(const []).hasRecommendations, isTrue);
  });
}
