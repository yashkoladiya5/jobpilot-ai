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

  int get savedCount => countFor('SAVED');
  int get appliedCount => countFor('APPLIED');
  int get interviewCount => countFor('INTERVIEW');
  int get offerCount => countFor('OFFER');
  int get rejectedCount => countFor('REJECTED');
  int get withdrawnCount => countFor('WITHDRAWN');

  /// Applications that are still in play: offers, rejections, and withdrawals
  /// have all left the active pipeline.
  int get activeApplications {
    final closed = rejectedCount + withdrawnCount + offerCount;
    final remaining = totalApplications - closed;
    return remaining < 0 ? 0 : remaining;
  }

  /// Interview conversion as a percentage of all applications, 0 when empty
  /// and clamped to 100 if inconsistent upstream data inflates the count.
  double get interviewRate {
    if (totalApplications <= 0) return 0;
    final rate = (interviewCount / totalApplications) * 100;
    return rate.clamp(0, 100).toDouble();
  }

  /// True when at least one application was updated in the recent window.
  bool get hasRecentActivity => recentActivity > 0;

  /// Offer conversion as a percentage of all applications, clamped to 100 to
  /// survive inconsistent upstream counts. 0 when there are no applications.
  double get offerRate {
    if (totalApplications <= 0) return 0;
    return ((offerCount / totalApplications) * 100).clamp(0, 100).toDouble();
  }

  /// Whole-number interview conversion for badge copy.
  int get interviewRatePercent => interviewRate.round();

  /// Whole-number offer conversion for badge copy.
  int get offerRatePercent => offerRate.round();

  /// Count entry for a single status key, or null when the payload omits it.
  StatusCount? statusEntry(String status) {
    final normalized = status.toUpperCase();
    for (final entry in byStatus) {
      if (entry.status.toUpperCase() == normalized) return entry;
    }
    return null;
  }

  /// Statuses with at least one application, ordered by descending count so
  /// the breakdown chart lists the largest segments first.
  List<StatusCount> get nonZeroStatuses {
    final entries = byStatus.where((s) => s.count > 0).toList();
    entries.sort((a, b) => b.count.compareTo(a.count));
    return entries;
  }

  /// Applications still awaiting a company response (applied + interview).
  int get awaitingResponse => appliedCount + interviewCount;

  /// Share of all applications that progressed to an interview or offer,
  /// clamped to 100 to survive inconsistent upstream counts.
  double get responseRate {
    if (totalApplications <= 0) return 0;
    final responded = interviewCount + offerCount;
    return ((responded / totalApplications) * 100).clamp(0, 100).toDouble();
  }

  /// Most recently updated application, or null when none were returned.
  RecentApplication? get latestApplication {
    if (recentApplications.isEmpty) return null;
    return recentApplications.reduce(
      (a, b) => a.appliedDate.isAfter(b.appliedDate) ? a : b,
    );
  }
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
