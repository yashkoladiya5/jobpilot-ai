import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

part 'dashboard_state.freezed.dart';

@freezed
sealed class DashboardState with _$DashboardState {
  const factory DashboardState.initial() = DashboardInitial;
  const factory DashboardState.loading() = DashboardLoading;
  const factory DashboardState.loaded(DashboardStats stats) = DashboardLoaded;
  const factory DashboardState.exportSuccess(DashboardStats stats, String message) = DashboardExportSuccess;
  const factory DashboardState.error(String message) = DashboardError;
}

/// Convenience predicates shared by dashboard widgets.
extension DashboardStateX on DashboardState {
  bool get isBusy => this is DashboardLoading;

  DashboardStats? get statsOrNull {
    final state = this;
    if (state is DashboardLoaded) return state.stats;
    if (state is DashboardExportSuccess) return state.stats;
    return null;
  }

  String? get errorMessage {
    final state = this;
    if (state is DashboardError) {
      final trimmed = state.message.trim();
      return trimmed.isEmpty ? 'Could not load your dashboard.' : trimmed;
    }
    return null;
  }
}
