import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';

void main() {
  PipelineAnalytics build() => PipelineAnalytics(
        totalApplications: 10,
        byStatus: [
          StatusCount(status: 'APPLIED', count: 4, percentage: 40),
          StatusCount(status: 'INTERVIEW', count: 2, percentage: 20),
          StatusCount(status: 'REJECTED', count: 0, percentage: 0),
        ],
        conversionRates: ConversionRates(
          appliedToInterview: 20,
          interviewToOffer: 10,
          overallSuccessRate: 12.5,
        ),
        averageDaysInPipeline: 9.5,
        topCompanies: [
          CompanyCount(company: 'Acme', count: 5),
          CompanyCount(company: 'Globex', count: 2),
        ],
        monthlyTrend: [
          MonthlyTrend(
            month: '2026-01',
            applications: 3,
            interviews: 1,
            offers: 0,
          ),
          MonthlyTrend(
            month: '2026-02',
            applications: 7,
            interviews: 2,
            offers: 1,
          ),
        ],
      );

  test('activeCount excludes terminal statuses', () {
    expect(build().activeCount, 6);
  });

  test('nonEmptyStatuses drops zero counts and sorts descending', () {
    final statuses = build().nonEmptyStatuses;
    expect(statuses.map((s) => s.status), ['APPLIED', 'INTERVIEW']);
  });

  test('latestMonth and topCompany pick the right entries', () {
    final analytics = build();
    expect(analytics.latestMonth?.month, '2026-02');
    expect(analytics.topCompany?.company, 'Acme');
  });
}
