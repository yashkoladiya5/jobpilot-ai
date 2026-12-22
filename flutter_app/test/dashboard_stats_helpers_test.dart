import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

DashboardStats _stats() => DashboardStats(
      totalApplications: 10,
      byStatus: [
        const StatusCount(status: 'APPLIED', count: 4),
        const StatusCount(status: 'INTERVIEW', count: 2),
        const StatusCount(status: 'OFFER', count: 1),
        const StatusCount(status: 'REJECTED', count: 0),
      ],
      recentApplications: [
        RecentApplication(
          id: 'a',
          companyName: 'Acme',
          role: 'Dev',
          status: 'APPLIED',
          appliedDate: DateTime.utc(2026),
        ),
        RecentApplication(
          id: 'b',
          companyName: 'Globex',
          role: 'Dev',
          status: 'INTERVIEW',
          appliedDate: DateTime.utc(2026, 2),
        ),
      ],
      recentActivity: 3,
      resumeCount: 2,
    );

void main() {
  test('statusEntry is case-insensitive and null when absent', () {
    final stats = _stats();
    expect(stats.statusEntry('applied')?.count, 4);
    expect(stats.statusEntry('withdrawn'), isNull);
  });

  test('nonZeroStatuses drops empty entries and sorts descending', () {
    expect(
      _stats().nonZeroStatuses.map((s) => s.status),
      ['APPLIED', 'INTERVIEW', 'OFFER'],
    );
  });

  test('responseRate counts interview and offer conversions', () {
    expect(_stats().awaitingResponse, 6);
    expect(_stats().responseRate, 30);
  });

  test('latestApplication picks the most recent row', () {
    expect(_stats().latestApplication?.id, 'b');
  });
}
