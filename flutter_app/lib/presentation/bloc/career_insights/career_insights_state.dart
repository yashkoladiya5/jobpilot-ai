import 'package:jobpilot_ai/domain/entities/career_insight.dart';

sealed class CareerInsightsState {}

class CareerInsightsInitial extends CareerInsightsState {}

class CareerInsightsLoading extends CareerInsightsState {}

class CareerInsightsLoaded extends CareerInsightsState {
  final CareerInsight insight;
  CareerInsightsLoaded(this.insight);

  int get overallHealth => insight.overallHealth;
  bool get hasSkillGaps => insight.hasSkillGaps;
}

class CareerInsightsError extends CareerInsightsState {
  final String message;
  CareerInsightsError(this.message);
}

/// Convenience predicates shared by the AI hub and insights screens.
extension CareerInsightsStateX on CareerInsightsState {
  bool get isBusy => this is CareerInsightsLoading;

  CareerInsight? get insightOrNull =>
      this is CareerInsightsLoaded ? (this as CareerInsightsLoaded).insight : null;

  String? get errorMessage {
    final state = this;
    if (state is CareerInsightsError) {
      final trimmed = state.message.trim();
      return trimmed.isEmpty ? 'Could not load career insights.' : trimmed;
    }
    return null;
  }
}
