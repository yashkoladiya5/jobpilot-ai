import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';

void main() {
  test('totalApplications and average days accept numeric strings and doubles',
      () {
    final fromDouble = PipelineAnalytics.fromJson({
      'totalApplications': 25.0,
      'averageDaysInPipeline': '12.5',
    });
    expect(fromDouble.totalApplications, 25);
    expect(fromDouble.averageDaysInPipeline, 12.5);
    expect(fromDouble.averageDaysLabel, '12.5 days');

    final fromString = PipelineAnalytics.fromJson({
      'totalApplications': ' 30 ',
      'averageDaysInPipeline': 7,
    });
    expect(fromString.totalApplications, 30);
    expect(fromString.averageDaysInPipeline, 7.0);

    final invalid = PipelineAnalytics.fromJson({
      'totalApplications': 'many',
      'averageDaysInPipeline': 'never',
    });
    expect(invalid.totalApplications, 0);
    expect(invalid.averageDaysInPipeline, 0.0);
    expect(invalid.averageDaysLabel, '0.0 days');
  });

  test('nested collections tolerate loose maps and stringified numbers', () {
    final analytics = PipelineAnalytics.fromJson({
      'totalApplications': 6,
      'byStatus': [
        {'status': 'APPLIED', 'count': '4', 'percentage': '66.7'},
        {1: 'ignored', 'status': 'OFFER', 'count': 2},
        'not-a-map',
      ],
      'conversionRates': {
        1: 'non-string keys are dropped',
        'appliedToInterview': '50.5',
        'interviewToOffer': 25,
        'overallSuccessRate': '0.08',
      },
      'topCompanies': [
        {'company': 'Acme', 'count': '3.0'},
      ],
      'monthlyTrend': [
        {
          'month': '2026-01',
          'applications': '3',
          'interviews': 1.5,
          'offers': '0',
        },
      ],
    });

    expect(analytics.byStatus, hasLength(2));
    expect(analytics.byStatus.first.count, 4);
    expect(analytics.byStatus.first.percentage, 66.7);
    expect(analytics.countFor('APPLIED'), 4);
    expect(analytics.countFor('OFFER'), 2);
    expect(analytics.conversionRates.appliedToInterview, 50.5);
    expect(analytics.conversionRates.interviewToOffer, 25.0);
    expect(analytics.conversionRates.overallSuccessRate, 0.08);
    expect(analytics.topCompany?.company, 'Acme');
    expect(analytics.topCompany?.count, 3);
    expect(analytics.latestMonth?.applications, 3);
    expect(analytics.latestMonth?.interviews, 1);
    expect(analytics.latestMonth?.offers, 0);
  });

  test('TimelineEntry parses loose counts and status maps', () {
    final entry = TimelineEntry.fromJson({
      'week': '2026-02-02',
      'count': '4',
      'statuses': {
        'APPLIED': '2',
        'OFFER': 1.9,
        'INVALID': 'n/a',
      },
    });

    expect(entry.week, '2026-02-02');
    expect(entry.count, 4);
    expect(entry.statuses, {'APPLIED': 2, 'OFFER': 1, 'INVALID': 0});

    final missing = TimelineEntry.fromJson({'count': 2.8});
    expect(missing.week, '');
    expect(missing.count, 2);
    expect(missing.statuses, isEmpty);

    final badStatuses = TimelineEntry.fromJson({'statuses': 'nope'});
    expect(badStatuses.statuses, isEmpty);
  });
}
