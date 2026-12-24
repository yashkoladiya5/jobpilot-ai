import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';

import 'support/fake_dio_client.dart';

void main() {
  late FakeDioClient client;
  late DashboardRemoteDataSource dataSource;

  setUp(() {
    client = FakeDioClient();
    dataSource = DashboardRemoteDataSource(client);
  });

  test('reads each stats endpoint through its own path', () async {
    await dataSource.getStats();
    await dataSource.getPipelineAnalytics();
    await dataSource.getTimelineData();
    await dataSource.getWeeklyActivity();
    await dataSource.getHealthScorecard();
    await dataSource.getConversionFunnel();
    await dataSource.getRejectionAnalytics();
    await dataSource.getOfferAnalytics();
    await dataSource.getSkillsGapAnalytics();
    await dataSource.getRetentionAnalytics();

    expect(
      client.requests.map((request) => request.path).toList(),
      [
        ApiConstants.dashboardStats,
        ApiConstants.pipelineAnalytics,
        ApiConstants.timelineAnalytics,
        ApiConstants.weeklyActivity,
        ApiConstants.healthScorecard,
        ApiConstants.conversionFunnel,
        ApiConstants.rejectionAnalytics,
        ApiConstants.offerAnalytics,
        ApiConstants.skillsGapAnalytics,
        ApiConstants.retentionAnalytics,
      ],
    );
    for (final request in client.requests) {
      expect(request.method, 'GET');
    }
  });

  test('dashboard bundle fetches stats and pipeline in parallel', () async {
    final bundle = await dataSource.getDashboardBundle();

    expect(
      client.requests.map((request) => request.path).toSet(),
      {ApiConstants.dashboardStats, ApiConstants.pipelineAnalytics},
    );
    expect(bundle.keys, containsAll(<String>['stats', 'pipeline']));
    expect(bundle['stats'], isA<Map<String, dynamic>>());
    expect(bundle['pipeline'], isA<Map<String, dynamic>>());
  });

  test('custom range analytics encodes startDate/endDate as ISO-8601', () async {
    final from = DateTime.utc(2026, 1, 2, 3, 4, 5);
    final to = DateTime.utc(2026, 2, 3, 4, 5, 6);

    await dataSource.getCustomRangeAnalytics(from: from, to: to);

    final path = client.requests.single.path;
    final uri = Uri.parse(path);
    expect(
      path.startsWith(ApiConstants.customRangeAnalytics),
      isTrue,
    );
    // The validator expects UTC ISO-8601 strings on these exact keys.
    expect(uri.queryParameters['startDate'], from.toIso8601String());
    expect(uri.queryParameters['endDate'], to.toIso8601String());
  });

  test('extension analytics helpers hit their dedicated endpoints', () async {
    await dataSource.getProductivityScore();
    await dataSource.getCareerGrowthAnalytics();
    await dataSource.getInterviewAnalytics();

    expect(
      client.requests.map((request) => request.path).toList(),
      [
        ApiConstants.productivityScore,
        ApiConstants.careerGrowthAnalytics,
        ApiConstants.interviewAnalytics,
      ],
    );
  });

  test('malformed payloads throw with the failing endpoint named', () async {
    client.response = 42;

    await expectLater(
      dataSource.getStats(),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains(ApiConstants.dashboardStats),
        ),
      ),
    );
  });
}
