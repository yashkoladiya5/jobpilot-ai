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
  test('concurrent refresh callers both receive the shared result', () async {
    final useCase = _MockGetStats();
    final completer = Completer<Either<Failure, DashboardStats>>();
    when(() => useCase(forceRefresh: true)).thenAnswer((_) => completer.future);
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.emit(DashboardLoaded(_stats(1)));
    bloc.add(const RefreshDashboard());
    bloc.add(const RefreshDashboard());
    await Future<void>.delayed(Duration.zero);

    completer.complete(Right(_stats(9)));
    for (var i = 0; i < 3; i++) {
      await Future<void>.delayed(Duration.zero);
    }

    expect((bloc.state as DashboardLoaded).stats.totalApplications, 9);
    verify(() => useCase(forceRefresh: true)).called(1);
  });

  test('initial load failure clears the in-flight flag for retry', () async {
    final useCase = _MockGetStats();
    when(() => useCase()).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'down')),
    );
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.add(const LoadDashboard());
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect(bloc.state, isA<DashboardError>());

    when(() => useCase()).thenAnswer((_) async => Right(_stats(11)));
    bloc.add(const LoadDashboard());
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect((bloc.state as DashboardLoaded).stats.totalApplications, 11);
  });

  test('refresh after an initial error loads and clears loading state', () async {
    final useCase = _MockGetStats();
    when(() => useCase()).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'down')),
    );
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.add(const LoadDashboard());
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }

    when(() => useCase(forceRefresh: true))
        .thenAnswer((_) async => Right(_stats(12)));
    bloc.add(const RefreshDashboard());
    for (var i = 0; i < 4; i++) {
      await Future<void>.delayed(Duration.zero);
    }
    expect(bloc.state, isA<DashboardLoaded>());
    expect(bloc.isBusy, isFalse);
  });
}
