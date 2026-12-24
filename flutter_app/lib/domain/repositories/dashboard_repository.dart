import 'package:dartz/dartz.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

/// Abstract definition of the Dashboard Repository.
/// Fetches aggregated statistics for the user's home screen.
abstract class DashboardRepository {
  /// Returns stats, serving a recent cached snapshot when one is available.
  Future<Either<Failure, DashboardStats>> getStats();

  /// Bypasses the cache and asks the backend for fresh stats. Used by
  /// user-initiated refreshes so a pull-to-refresh always hits the network.
  Future<Either<Failure, DashboardStats>> refreshStats();
}
