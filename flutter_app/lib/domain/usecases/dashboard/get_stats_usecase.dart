import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/repositories/dashboard_repository.dart';

@injectable
class GetStatsUseCase {
  final DashboardRepository repository;
  GetStatsUseCase(this.repository);

  /// When [forceRefresh] is set the cache TTL is bypassed so the call always
  /// reaches the backend.
  Future<Either<Failure, DashboardStats>> call({bool forceRefresh = false}) {
    return forceRefresh
        ? repository.refreshStats()
        : repository.getStats();
  }
}
