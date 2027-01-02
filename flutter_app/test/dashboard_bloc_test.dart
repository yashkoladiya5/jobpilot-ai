import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/repositories/dashboard_repository.dart';
import 'package:jobpilot_ai/domain/usecases/dashboard/get_stats_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_event.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_state.dart';

class MockDashboardRepository implements DashboardRepository {
  final bool shouldFail;
  MockDashboardRepository({this.shouldFail = false});

  @override
  Future<Either<Failure, DashboardStats>> getStats() async {
    if (shouldFail) {
      return const Left(Failure.serverFailure(message: 'Failed to fetch dashboard statistics'));
    }
    const stats = DashboardStats(
      totalApplications: 12,
      byStatus: [],
      recentApplications: [],
      recentActivity: 4,
      resumeCount: 1,
    );
    return const Right(stats);
  }

  @override
  Future<Either<Failure, DashboardStats>> refreshStats() => getStats();
}

/// Returns a different payload on every call so state deduplication cannot
/// hide the emission under test: bloc skips consecutive equal states.
/// Separately counts TTL-bypassing refresh calls so tests can assert the
/// pull-to-refresh path never goes through the cached getStats entry point.
class CountingDashboardRepository implements DashboardRepository {
  int calls = 0;
  int refreshCalls = 0;

  Future<Either<Failure, DashboardStats>> _next() async {
    calls++;
    return Right(DashboardStats(
      totalApplications: 12 + calls,
      byStatus: const [],
      recentApplications: const [],
      recentActivity: 4,
      resumeCount: 1,
    ));
  }

  @override
  Future<Either<Failure, DashboardStats>> getStats() => _next();

  @override
  Future<Either<Failure, DashboardStats>> refreshStats() {
    refreshCalls++;
    return _next();
  }
}

void main() {
  CountingDashboardRepository? capturedRepo;

  group('DashboardBloc Tests', () {
    const testStats = DashboardStats(
      totalApplications: 12,
      byStatus: [],
      recentApplications: [],
      recentActivity: 4,
      resumeCount: 1,
    );

    blocTest<DashboardBloc, DashboardState>(
      'emits [DashboardLoading, DashboardLoaded] on LoadDashboard success',
      build: () {
        final repo = MockDashboardRepository();
        final useCase = GetStatsUseCase(repo);
        return DashboardBloc(getStatsUseCase: useCase);
      },
      act: (bloc) => bloc.add(const LoadDashboard()),
      expect: () => [
        const DashboardLoading(),
        const DashboardLoaded(testStats),
      ],
    );

    blocTest<DashboardBloc, DashboardState>(
      'emits [DashboardLoading, DashboardError] on LoadDashboard failure',
      build: () {
        final repo = MockDashboardRepository(shouldFail: true);
        final useCase = GetStatsUseCase(repo);
        return DashboardBloc(getStatsUseCase: useCase);
      },
      act: (bloc) => bloc.add(const LoadDashboard()),
      expect: () => [
        const DashboardLoading(),
        const DashboardError('Failed to fetch dashboard statistics'),
      ],
    );

    blocTest<DashboardBloc, DashboardState>(
      'LoadDashboard is ignored while another load is in flight',
      seed: () => const DashboardLoading(),
      build: () {
        final repo = CountingDashboardRepository();
        capturedRepo = repo;
        return DashboardBloc(getStatsUseCase: GetStatsUseCase(repo));
      },
      act: (bloc) => bloc.add(const LoadDashboard()),
      expect: () => <DashboardState>[],
      verify: (_) {
        expect(capturedRepo!.calls, 0);
      },
    );

  blocTest<DashboardBloc, DashboardState>(
    'RefreshDashboard keeps loaded stats visible and emits updated stats',
      seed: () => const DashboardLoaded(testStats),
      build: () {
        final repo = CountingDashboardRepository();
        final useCase = GetStatsUseCase(repo);
        return DashboardBloc(getStatsUseCase: useCase);
      },
      act: (bloc) => bloc.add(const RefreshDashboard()),
      expect: () => [
        // No DashboardLoading flash: the seeded stats stay on screen while
        // the fetch runs, and only the updated payload is emitted.
        isA<DashboardLoaded>()
            .having((s) => s.stats.totalApplications, 'total', 13)
            .having((s) => s.stats.recentActivity, 'activity', 4),
      ],
    );

    blocTest<DashboardBloc, DashboardState>(
      'RefreshDashboard bypasses the repository cache path',
      seed: () => const DashboardLoaded(testStats),
      build: () {
        final repo = CountingDashboardRepository();
        final useCase = GetStatsUseCase(repo);
        // Expose the repository through a captured variable so the verify
        // block can assert refreshStats (not getStats) produced the update.
        capturedRepo = repo;
        return DashboardBloc(getStatsUseCase: useCase);
      },
      act: (bloc) => bloc.add(const RefreshDashboard()),
      expect: () => [
        isA<DashboardLoaded>()
            .having((s) => s.stats.totalApplications, 'total', 13),
      ],
      verify: (_) {
        expect(capturedRepo!.refreshCalls, 1);
      },
    );

    blocTest<DashboardBloc, DashboardState>(
      'ExportDashboardData is ignored before stats are loaded',
      build: () {
        final repo = MockDashboardRepository();
        final useCase = GetStatsUseCase(repo);
        return DashboardBloc(getStatsUseCase: useCase);
      },
      act: (bloc) => bloc.add(const ExportDashboardData()),
      expect: () => <DashboardState>[],
    );
  });
}
