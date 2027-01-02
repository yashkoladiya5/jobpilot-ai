import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/usecases/dashboard/get_stats_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_event.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockGetStats extends Mock implements GetStatsUseCase {}

DashboardStats _stats(int total) => DashboardStats(
      totalApplications: total,
      byStatus: const [],
      recentApplications: const [],
      recentActivity: 0,
      resumeCount: 1,
    );

void main() {
  late _MockGetStats useCase;

  setUp(() {
    useCase = _MockGetStats();
  });

  test('load flag resets after a failed refresh so retry works', () async {
    when(() => useCase(forceRefresh: true)).thenAnswer(
      (_) async => const Left(Failure.networkFailure(message: 'offline')),
    );
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.emit(DashboardLoaded(_stats(2)));
    bloc.add(const RefreshDashboard());
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    // Failed refresh keeps previously loaded stats.
    expect(bloc.state, isA<DashboardLoaded>());
    expect((bloc.state as DashboardLoaded).stats.totalApplications, 2);

    when(() => useCase(forceRefresh: true))
        .thenAnswer((_) async => Right(_stats(6)));
    bloc.add(const RefreshDashboard());
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect((bloc.state as DashboardLoaded).stats.totalApplications, 6);
    verify(() => useCase(forceRefresh: true)).called(2);
  });

  test('load flag resets after an exception path completes', () async {
    final completer = Completer<Either<Failure, DashboardStats>>();
    when(() => useCase(forceRefresh: true)).thenAnswer((_) => completer.future);
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.emit(DashboardLoaded(_stats(1)));
    bloc.add(const RefreshDashboard());
    await Future<void>.delayed(Duration.zero);
    expect(bloc.isBusy, isFalse);

    completer.complete(Right(_stats(4)));
    await Future<void>.delayed(Duration.zero);
    expect((bloc.state as DashboardLoaded).stats.totalApplications, 4);
    expect(bloc.isBusy, isFalse);
  });

  test('a second refresh works after the first completes', () async {
    when(() => useCase(forceRefresh: true))
        .thenAnswer((_) async => Right(_stats(7)));
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.emit(DashboardLoaded(_stats(1)));
    bloc.add(const RefreshDashboard());
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    bloc.add(const RefreshDashboard());
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    verify(() => useCase(forceRefresh: true)).called(2);
    expect((bloc.state as DashboardLoaded).stats.totalApplications, 7);
  });
}
