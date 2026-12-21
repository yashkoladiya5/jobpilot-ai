import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/domain/repositories/analytics_repository.dart';

@LazySingleton(as: AnalyticsRepository)
class AnalyticsRepositoryImpl implements AnalyticsRepository {
  final DashboardRemoteDataSource _remoteDataSource;

  AnalyticsRepositoryImpl(this._remoteDataSource);

  Future<Either<Failure, PipelineAnalytics>>? _inFlightPipeline;
  Future<Either<Failure, List<TimelineEntry>>>? _inFlightTimeline;

  @override
  Future<Either<Failure, PipelineAnalytics>> getPipelineAnalytics() {
    // Multiple analytics widgets can mount at once; share one request instead
    // of hitting the backend repeatedly for the same payload.
    final inFlight = _inFlightPipeline;
    if (inFlight != null) {
      return inFlight;
    }
    final request = guardRepositoryCall(() async {
      final response = await _remoteDataSource.getPipelineAnalytics();
      return wrapEnvelopeObject(
        response,
        PipelineAnalytics.fromJson,
        fallbackMessage: 'Failed to get pipeline analytics',
      );
    });
    _inFlightPipeline = request;
    return request.whenComplete(() {
      // Only clear the slot if a newer request has not replaced this one.
      if (identical(_inFlightPipeline, request)) _inFlightPipeline = null;
    });
  }

  @override
  Future<Either<Failure, List<TimelineEntry>>> getTimelineData() {
    // Share one timeline request across widgets that mount together.
    final inFlight = _inFlightTimeline;
    if (inFlight != null) return inFlight;
    final request = guardRepositoryCall(() async {
      final response = await _remoteDataSource.getTimelineData();
      return wrapEnvelopeList(
        response,
        TimelineEntry.fromJson,
        fallbackMessage: 'Failed to load timeline data',
      );
    });
    _inFlightTimeline = request;
    return request.whenComplete(() {
      if (identical(_inFlightTimeline, request)) _inFlightTimeline = null;
    });
  }

  @override
  Future<Either<Failure, void>> refreshAnalyticsData() async {
    // Refresh both datasets in parallel so a pull-to-refresh never leaves the
    // timeline showing data from the previous session.
    final pipelineFuture = getPipelineAnalytics();
    final timelineFuture = getTimelineData();
    final pipelineResult = await pipelineFuture;
    final timelineResult = await timelineFuture;
    return pipelineResult.fold(
      (failure) => Left<Failure, void>(failure),
      (_) => timelineResult.fold(
        (failure) => Left<Failure, void>(failure),
        (_) => const Right<Failure, void>(null),
      ),
    );
  }
}
