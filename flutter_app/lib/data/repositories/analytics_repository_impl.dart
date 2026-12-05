import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/domain/repositories/analytics_repository.dart';

@LazySingleton(as: AnalyticsRepository)
class AnalyticsRepositoryImpl implements AnalyticsRepository {
  final DashboardRemoteDataSource _remoteDataSource;

  AnalyticsRepositoryImpl(this._remoteDataSource);

  Future<Either<Failure, PipelineAnalytics>>? _inFlightPipeline;

  @override
  Future<Either<Failure, PipelineAnalytics>> getPipelineAnalytics() {
    // Multiple analytics widgets can mount at once; share one request instead
    // of hitting the backend repeatedly for the same payload.
    final inFlight = _inFlightPipeline;
    if (inFlight != null) {
      return inFlight;
    }
    final request = _guard(() async {
      final response = await _remoteDataSource.getPipelineAnalytics();
      return _envelopeObject(
        response,
        PipelineAnalytics.fromJson,
        fallbackMessage: 'Failed to get pipeline analytics',
      );
    });
    _inFlightPipeline = request;
    return request.whenComplete(() => _inFlightPipeline = null);
  }

  @override
  Future<Either<Failure, List<TimelineEntry>>> getTimelineData() {
    return _guard(() async {
      final response = await _remoteDataSource.getTimelineData();
      return _envelopeList(
        response,
        TimelineEntry.fromJson,
        fallbackMessage: 'Failed to load timeline data',
      );
    });
  }

  @override
  Future<Either<Failure, void>> refreshAnalyticsData() async {
    final result = await getPipelineAnalytics();
    return result.fold(
      (failure) => Left<Failure, void>(failure),
      (_) => const Right<Failure, void>(null),
    );
  }
}

Future<Either<Failure, T>> _guard<T>(
  Future<Either<Failure, T>> Function() action,
) async {
  try {
    return await action();
  } on DioException catch (e) {
    return Left(mapDioError(e));
  } on FormatException catch (e) {
    return Left(
      Failure.serverFailure(message: 'Invalid server response: ${e.message}'),
    );
  } catch (e) {
    return Left(Failure.unknownFailure(message: 'Unexpected error: $e'));
  }
}

Map<String, dynamic> _parseMap(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  throw const FormatException('Expected a JSON object in the response data');
}

List<T> _parseList<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) {
  if (data is! List) {
    throw const FormatException('Expected a JSON array in the response data');
  }
  return data
      .whereType<Map>()
      .map((item) => fromJson(Map<String, dynamic>.from(item)))
      .toList();
}

T _parseObject<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) =>
    fromJson(_parseMap(data));

Failure _envelopeFailure(
  ApiResponseModel<dynamic> apiResponse,
  String fallbackMessage,
) {
  final message = apiResponse.message.trim();
  return Failure.serverFailure(
    message: message.isNotEmpty ? message : fallbackMessage,
  );
}

Either<Failure, T> _envelopeObject<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<T>.fromJson(
    response,
    (data) => _parseObject(data, fromJson),
  );
  final data = apiResponse.data;
  if (data == null) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(data);
}

Either<Failure, List<T>> _envelopeList<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<List<T>>.fromJson(
    response,
    (data) => _parseList(data, fromJson),
  );
  if (apiResponse.isFailure) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(apiResponse.data ?? []);
}
