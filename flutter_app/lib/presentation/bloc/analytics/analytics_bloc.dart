import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/analytics/get_pipeline_analytics_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/analytics/get_timeline_data_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_event.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_state.dart';

/// Manages the state of the analytics screen, fetching both pipeline and timeline data.
@injectable
class AnalyticsBloc extends Bloc<AnalyticsEvent, AnalyticsState> {
  final GetPipelineAnalyticsUseCase _getPipeline;
  final GetTimelineDataUseCase _getTimeline;

  AnalyticsBloc(this._getPipeline, this._getTimeline)
      : super(const AnalyticsInitial()) {
    on<LoadPipelineAnalytics>(_onLoadPipeline);
    on<LoadTimelineData>(_onLoadTimeline);
    on<RefreshAllAnalytics>(_onRefreshAll);
  }

  Future<void> _onLoadPipeline(
    LoadPipelineAnalytics event,
    Emitter<AnalyticsState> emit,
  ) async {
    final currentState = state;
    // Ignore duplicate pipeline loads while the initial cold load is running.
    // Warm reloads stay allowed because they also clear a refresh spinner.
    if (currentState is AnalyticsLoading) return;
    final isAlreadyLoaded = currentState is AnalyticsLoaded;
    if (!isAlreadyLoaded) emit(const AnalyticsLoading());
    
    final result = await _getPipeline();
    
    if (emit.isDone) return;
    result.fold(
      (failure) {
        if (!isAlreadyLoaded) {
          emit(AnalyticsError(failure.userMessage));
        } else if (state is AnalyticsLoaded) {
          // Clear the refresh spinner when a background refresh fails.
          emit((state as AnalyticsLoaded).copyWith(isRefreshing: false));
        }
      },
      (analytics) {
        if (state is AnalyticsLoaded) {
          // Clear the spinner on success too; otherwise a warm reload started
          // while refreshing would leave the indicator stuck forever.
          emit(
            (state as AnalyticsLoaded).copyWith(
              analytics: analytics,
              isRefreshing: false,
            ),
          );
        } else {
          emit(AnalyticsLoaded(analytics: analytics));
        }
      },
    );
  }

  Future<void> _onLoadTimeline(
    LoadTimelineData event,
    Emitter<AnalyticsState> emit,
  ) async {
    final currentState = state;
    if (currentState is AnalyticsLoading) return;
    if (currentState is AnalyticsLoaded) {
      if (currentState.isRefreshing) return;
      emit(currentState.copyWith(isRefreshing: true));
      final timelineResult = await _getTimeline();
      if (emit.isDone) return;
      timelineResult.fold(
        (failure) => emit(currentState.copyWith(isRefreshing: false)),
        (timeline) => emit(
          currentState.copyWith(timeline: timeline, isRefreshing: false),
        ),
      );
      return;
    }

    // Cold start: the timeline cannot render without pipeline metrics, so
    // load both and emit a complete state. Previously a timeline-only
    // dispatch silently discarded the fetched entries when the state was
    // not yet AnalyticsLoaded.
    emit(const AnalyticsLoading());
    final pipelineResult = await _getPipeline();
    if (emit.isDone) return;
    final timelineResult = await _getTimeline();
    if (emit.isDone) return;
    pipelineResult.fold(
      (failure) => emit(AnalyticsError(failure.userMessage)),
      (analytics) => timelineResult.fold(
        (_) => emit(AnalyticsLoaded(analytics: analytics)),
        (timeline) => emit(
          AnalyticsLoaded(analytics: analytics, timeline: timeline),
        ),
      ),
    );
  }

  Future<void> _onRefreshAll(
    RefreshAllAnalytics event,
    Emitter<AnalyticsState> emit,
  ) async {
    final current = state;
    // Ignore duplicate refreshes triggered by rapid pull-to-refresh gestures
    // or while an initial cold load is still in flight.
    if (current is AnalyticsLoading) return;
    if (current is AnalyticsLoaded && current.isRefreshing) return;
    final hadData = current is AnalyticsLoaded;
    if (!hadData) {
      emit(const AnalyticsLoading());
    } else {
      emit(current.copyWith(isRefreshing: true));
    }
    // Fetch both datasets concurrently to halve the refresh latency.
    final pipelineFuture = _getPipeline();
    final timelineFuture = _getTimeline();
    final pipelineResult = await pipelineFuture;
    if (emit.isDone) return;
    final timelineResult = await timelineFuture;
    if (emit.isDone) return;
    // A timeline failure must not discard fresh pipeline metrics, and any
    // failure during a background refresh must still clear the spinner.
    final fetchedTimeline = timelineResult.fold(
      (_) => null,
      (timeline) => timeline,
    );
    pipelineResult.fold(
      (failure) {
        if (!hadData) {
          emit(AnalyticsError(failure.userMessage));
          return;
        }
        // A stale dataset on screen beats a blank error page during refresh.
        final previous = current;
        emit(previous.copyWith(
          isRefreshing: false,
          timeline: fetchedTimeline ?? previous.timeline,
        ));
      },
      (analytics) {
        final previousTimeline = current is AnalyticsLoaded
            ? current.timeline
            : null;
        emit(AnalyticsLoaded(
          analytics: analytics,
          timeline: fetchedTimeline ?? previousTimeline,
        ));
      },
    );
  }

  /// True while analytics are loading for the first time.
  bool get isBusy => state is AnalyticsLoading;
}
