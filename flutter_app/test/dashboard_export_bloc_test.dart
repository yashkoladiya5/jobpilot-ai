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

DashboardStats _stats(int total) => DashboardStats(
      totalApplications: total,
      byStatus: const [],
      recentApplications: const [],
      recentActivity: 1,
      resumeCount: 1,
    );

class _ExportRepository implements DashboardRepository {
  _ExportRepository(this.results);

  final List<Either<Failure, DashboardStats>> results;
  int getStatsCalls = 0;

  @override
  Future<Either<Failure, DashboardStats>> getStats() async {
    final index = getStatsCalls < results.length
        ? getStatsCalls
        : results.length - 1;
    getStatsCalls++;
    return results[index];
  }

  @override
  Future<Either<Failure, DashboardStats>> refreshStats() => getStats();
}

void main() {
  late _ExportRepository captured;

  blocTest<DashboardBloc, DashboardState>(
    'export emits success then reloads stats, ignoring duplicate taps',
    seed: () => DashboardLoaded(_stats(1)),
    build: () {
      captured = _ExportRepository([Right(_stats(2))]);
      return DashboardBloc(
        getStatsUseCase: GetStatsUseCase(captured),
      );
    },
    act: (bloc) {
      bloc.add(const ExportDashboardData(format: 'CSV'));
      bloc.add(const ExportDashboardData());
    },
    wait: const Duration(milliseconds: 2400),
    expect: () => [
      const DashboardLoading(),
      isA<DashboardExportSuccess>()
          .having((s) => s.message, 'message',
              'Data exported successfully to CSV format')
          .having((s) => s.stats.totalApplications, 'seed total', 1),
      isA<DashboardLoaded>().having((s) => s.stats.totalApplications, 'fresh', 2),
    ],
    verify: (_) {
      expect(captured.getStatsCalls, 1);
    },
  );

  blocTest<DashboardBloc, DashboardState>(
    'a failed post-export reload keeps the export success state',
    seed: () => DashboardLoaded(_stats(1)),
    build: () {
      captured = _ExportRepository([
        const Left(Failure.serverFailure(message: 'reload failed')),
      ]);
      return DashboardBloc(
        getStatsUseCase: GetStatsUseCase(captured),
      );
    },
    act: (bloc) => bloc.add(const ExportDashboardData()),
    wait: const Duration(milliseconds: 2400),
    expect: () => [
      const DashboardLoading(),
      isA<DashboardExportSuccess>(),
    ],
  );
}
