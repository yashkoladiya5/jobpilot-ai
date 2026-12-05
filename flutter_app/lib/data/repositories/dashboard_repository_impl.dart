import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/repositories/dashboard_repository.dart';

/// Concrete implementation of the DashboardRepository.
/// Fetches statistics from the remote API and maps them to domain entities.
@LazySingleton(as: DashboardRepository)
class DashboardRepositoryImpl implements DashboardRepository {
  final DashboardRemoteDataSource _remoteDataSource;

  DashboardRepositoryImpl(this._remoteDataSource);

  DashboardStats? _cachedStats;
  DateTime? _lastFetchTime;
  Future<Either<Failure, DashboardStats>>? _inFlight;
  static const _cacheDuration = Duration(minutes: 5);

  @override
  Future<Either<Failure, DashboardStats>> getStats() {
    final cached = _cachedStats;
    final lastFetch = _lastFetchTime;
    if (cached != null &&
        lastFetch != null &&
        DateTime.now().difference(lastFetch) < _cacheDuration) {
      return Future.value(Right(cached));
    }
    // Deduplicate concurrent calls so parallel widgets share one
    // network request instead of stampeding the backend.
    final inFlight = _inFlight;
    if (inFlight != null) {
      return inFlight;
    }
    final request = _fetchStats();
    _inFlight = request;
    return request.whenComplete(() => _inFlight = null);
  }

  Future<Either<Failure, DashboardStats>> _fetchStats() async {
    try {
      final response = await _remoteDataSource.getStats();
      final apiResponse = ApiResponseModel<DashboardStats>.fromJson(
        response,
        (data) => DashboardStats.fromJson(_parseMap(data)),
      );
      final stats = apiResponse.data;
      if (stats == null) {
        return Left(_envelopeFailure(apiResponse, 'No stats data returned'));
      }

      // Update the cache on successful fetch
      _cachedStats = stats;
      _lastFetchTime = DateTime.now();

      return Right(stats);
    } on DioException catch (e) {
      // Serve stale cache when a refresh fails and the network is
      // unreachable, so the dashboard still shows something useful.
      final cached = _cachedStats;
      if (cached != null && _isNetworkError(e)) {
        return Right(cached);
      }
      return Left(mapDioError(e));
    } on FormatException {
      final cached = _cachedStats;
      if (cached != null) {
        return Right(cached);
      }
      return const Left(
        Failure.serverFailure(message: 'Invalid stats response from the server'),
      );
    }
  }

  bool _isNetworkError(DioException e) {
    switch (e.type) {
      case DioExceptionType.connectionError:
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.sendTimeout:
        return true;
      default:
        return false;
    }
  }

  /// Manually clear the cache to force a fresh fetch on the next request.
  void clearCache() {
    _cachedStats = null;
    _lastFetchTime = null;
  }

  /// Whether a cached snapshot is currently available for instant rendering.
  bool get hasCachedStats => _cachedStats != null;

  /// Drops the cache and immediately refetches stats.
  /// Used by pull-to-refresh so stale data is never shown after a gesture.
  Future<Either<Failure, DashboardStats>> forceRefresh() {
    clearCache();
    return getStats();
  }
}

Map<String, dynamic> _parseMap(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  throw const FormatException('Expected a JSON object in the response data');
}

Failure _envelopeFailure(
  ApiResponseModel<dynamic> apiResponse,
  String fallbackMessage,
) {
  final message = apiResponse.message.trim();
  return Failure.serverFailure(
    message: message.isNotEmpty ? message : fallbackMessage,
  );
}
