import 'package:freezed_annotation/freezed_annotation.dart';
part 'dashboard_stats.freezed.dart';
part 'dashboard_stats.g.dart';

/// Data model representing the user's dashboard statistics.
/// Includes application counts, breakdown by status, and recent activity.
@freezed
class DashboardStats with _$DashboardStats {
  const DashboardStats._();

  const factory DashboardStats({
    required int totalApplications,
    required List<StatusCount> byStatus,
    required List<RecentApplication> recentApplications,
    required int recentActivity,
    required int resumeCount,
  }) = _DashboardStats;

  factory DashboardStats.fromJson(Map<String, dynamic> json) =>
      _$DashboardStatsFromJson(json);

  /// Count for one backend status key (e.g. 'INTERVIEW'), 0 when absent.
  int countFor(String status) => byStatus
      .where((s) => s.status.toUpperCase() == status.toUpperCase())
      .fold(0, (sum, s) => sum + s.count);

  /// True when the account has no tracked activity at all.
  bool get isEmpty => totalApplications == 0 && resumeCount == 0;
}

@freezed
class StatusCount with _$StatusCount {
  const factory StatusCount({
    required String status,
    required int count,
  }) = _StatusCount;

  factory StatusCount.fromJson(Map<String, dynamic> json) =>
      _$StatusCountFromJson(json);
}

@freezed
class RecentApplication with _$RecentApplication {
  const factory RecentApplication({
    required String id,
    required String companyName,
    required String role,
    required String status,
    required DateTime appliedDate,
  }) = _RecentApplication;

  factory RecentApplication.fromJson(Map<String, dynamic> json) =>
      _$RecentApplicationFromJson(json);
}
