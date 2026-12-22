import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';

sealed class AnalyticsState {
  const AnalyticsState();

  /// True while the initial analytics request is in flight.
  bool get isInitialLoad => this is AnalyticsLoading;
}

class AnalyticsInitial extends AnalyticsState {
  const AnalyticsInitial();
}

class AnalyticsLoading extends AnalyticsState {
  const AnalyticsLoading();
}

class AnalyticsLoaded extends AnalyticsState {
  final PipelineAnalytics analytics;
  final List<TimelineEntry>? timeline;
  final bool isRefreshing;

  AnalyticsLoaded({
    required this.analytics,
    this.timeline,
    this.isRefreshing = false,
  });

  AnalyticsLoaded copyWith({
    PipelineAnalytics? analytics,
    List<TimelineEntry>? timeline,
    bool? isRefreshing,
  }) {
    return AnalyticsLoaded(
      analytics: analytics ?? this.analytics,
      timeline: timeline ?? this.timeline,
      isRefreshing: isRefreshing ?? this.isRefreshing,
    );
  }

  /// True when timeline data was loaded alongside the pipeline metrics.
  bool get hasTimelineData => timeline?.isNotEmpty ?? false;

  /// True when the pipeline has no applications to chart yet.
  bool get isEmpty => !analytics.hasData;

  /// Timeline entries safe to iterate without null checks.
  List<TimelineEntry> get timelineEntries => timeline ?? const [];
}

class AnalyticsError extends AnalyticsState {
  final String message;

  const AnalyticsError(this.message);

  /// Never-empty message safe to render directly.
  String get userMessage =>
      message.trim().isEmpty ? 'Could not load analytics.' : message.trim();
}
