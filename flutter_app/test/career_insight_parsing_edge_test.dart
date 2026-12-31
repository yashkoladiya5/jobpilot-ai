import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';

void main() {
  group('CareerInsight.fromJson tolerant parsing', () {
    test('accepts numeric strings and rejects non-finite values', () {
      final insight = CareerInsight.fromJson({
        'careerScore': ' 82.5 ',
        'interviewReadiness': 'NaN',
        'resumeStrength': 'Infinity',
        'jobMatchQuality': 71,
        'applicationSuccessRate': 'not-a-number',
        'skillGaps': <dynamic>['  Dart ', 'dart', '', 42, null, 'Flutter'],
        'recommendations': 'not-a-list',
        'weeklyProgress': <dynamic>[
          {'date': '2026-02-01T00:00:00Z', 'score': ' 60.5 ', 'label': 'W1'},
          'not-a-map',
          <dynamic, dynamic>{1: 'non-string-key'},
          {'date': 123, 'score': 'bad', 'label': 99},
        ],
      });

      expect(insight.careerScore, 82.5);
      expect(insight.interviewReadiness, 0);
      expect(insight.resumeStrength, 0);
      expect(insight.jobMatchQuality, 71);
      expect(insight.applicationSuccessRate, 0);
      expect(insight.skillGaps, ['Dart', 'Flutter']);
      expect(insight.recommendations, isEmpty);

      // The first entry parses, the non-map and non-string-key entries are
      // skipped, and the malformed final entry falls back to defaults.
      expect(insight.history, hasLength(2));
      expect(insight.history.first.score, 60.5);
      expect(insight.history.first.label, 'W1');
      expect(insight.history.last.score, 0);
      expect(insight.history.last.label, '');
    });

    test('treats a non-list weeklyProgress as empty history', () {
      final insight = CareerInsight.fromJson({
        'careerScore': 50,
        'weeklyProgress': {'date': '2026-01-01', 'score': 50},
      });

      expect(insight.history, isEmpty);
    });
  });

  group('CareerHistoryPoint.fromJson edge cases', () {
    test('coerces numeric strings and drops non-string labels', () {
      final point = CareerHistoryPoint.fromJson({
        'date': ' 2026-03-04T05:06:07Z ',
        'score': '77.25',
        'label': 123,
      });

      expect(point.date, DateTime.utc(2026, 3, 4, 5, 6, 7));
      expect(point.score, 77.25);
      expect(point.label, '');
    });

    test('falls back to now and zero for unusable fields', () {
      final before = DateTime.now();
      final point = CareerHistoryPoint.fromJson({
        'date': 20260101,
        'score': double.nan,
      });
      final after = DateTime.now();

      expect(point.score, 0);
      expect(point.label, '');
      expect(point.date.isBefore(before), isFalse);
      expect(point.date.isAfter(after), isFalse);
    });
  });
}
