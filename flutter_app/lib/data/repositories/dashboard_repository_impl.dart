import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';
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
    return request.whenComplete(() {
      // A forced refresh may have replaced this request; never clear a newer
      // in-flight future when an older one settles.
      if (identical(_inFlight, request)) _inFlight = null;
    });
  }

  @override
  Future<Either<Failure, DashboardStats>> refreshStats() {
    // Bypass the TTL check but keep the cached snapshot for the offline
    // fallback: a failed refresh should still fall back to the last good data.
    // Dropping the in-flight slot forces a fresh request instead of joining
    // a stale pre-refresh one.
    _lastFetchTime = null;
    _inFlight = null;
    return getStats();
  }

  Future<Either<Failure, DashboardStats>> _fetchStats() async {
    try {
      final response = await _remoteDataSource.getStats();
      final apiResponse = ApiResponseModel<DashboardStats>.fromJson(
        response,
        (data) => DashboardStats.fromJson(parseJsonMap(data)),
      );
      final stats = apiResponse.data;
      if (stats == null) {
        return Left(envelopeFailure(apiResponse, 'No stats data returned'));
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
    } on ServerException catch (e) {
      // The remote datasource throws ServerException when the envelope itself
      // is malformed; treat it like any other invalid payload instead of
      // letting it escape the repository.
      final cached = _cachedStats;
      if (cached != null) {
        return Right(cached);
      }
      return Left(
        Failure.serverFailure(
          message: e.userMessage.isEmpty
              ? 'Invalid stats response from the server'
              : e.userMessage,
        ),
      );
    } on TypeError {
      final cached = _cachedStats;
      if (cached != null) {
        return Right(cached);
      }
      return const Left(
        Failure.serverFailure(message: 'Invalid stats response from the server'),
      );
    } catch (_) {
      return const Left(
        Failure.unknownFailure(
          message: 'Unexpected error while loading dashboard statistics',
        ),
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
}
