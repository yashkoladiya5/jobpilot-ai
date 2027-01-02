import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';

void main() {
  group('PipelineAnalytics negative and loose values', () {
    test('rejects negative counts instead of subtracting from totals', () {
      final analytics = PipelineAnalytics.fromJson({
        'totalApplications': -5,
        'byStatus': [
          {'status': 'APPLIED', 'count': '-3', 'percentage': '10'},
          {'status': 'OFFER', 'count': 4, 'percentage': 20},
        ],
        'monthlyTrend': [
          {
            'month': '2026-01',
            'applications': '-2',
            'interviews': 1,
            'offers': 0,
          },
        ],
      });

      expect(analytics.totalApplications, 0);
      expect(analytics.countFor('APPLIED'), 0);
      expect(analytics.countFor('OFFER'), 4);
      expect(analytics.latestMonth?.applications, 0);
      expect(analytics.latestMonth?.interviews, 1);
      expect(analytics.hasData, isFalse);
    });

    test('TimelineEntry parses a non-string week safely', () {
      final entry = TimelineEntry.fromJson({
        'week': 202602,
        'count': '-1',
        'statuses': {
          'APPLIED': '-2',
          'OFFER': '3',
        },
      });

      expect(entry.week, '');
      expect(entry.count, 0);
      expect(entry.statuses, {'APPLIED': 0, 'OFFER': 3});
    });
  });

  group('User.maskedEmail single-character local parts', () {
    test('fully hides a one-character local part', () {
      const user = User(id: 'u1', email: 'a@example.com', name: 'Ada');
      expect(user.maskedEmail, '***@example.com');
    });

    test('keeps the first character for longer local parts', () {
      const user = User(id: 'u1', email: 'ada@example.com', name: 'Ada');
      expect(user.maskedEmail, 'a***@example.com');
    });
  });
}
