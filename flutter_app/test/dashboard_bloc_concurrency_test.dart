import 'dart:async';

import 'package:bloc_test/bloc_test.dart';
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

  test('duplicate cold LoadDashboard events trigger one stats request',
      () async {
    final completer = Completer<Either<Failure, DashboardStats>>();
    when(() => useCase()).thenAnswer((_) => completer.future);
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.add(const LoadDashboard());
    await Future<void>.delayed(Duration.zero);
    bloc.add(const LoadDashboard());
    await Future<void>.delayed(Duration.zero);

    verify(() => useCase()).called(1);
    completer.complete(Right(_stats(3)));
    await Future<void>.delayed(Duration.zero);
    expect(bloc.state, isA<DashboardLoaded>());
  });

  test('refresh called twice while in flight only hits the usecase once',
      () async {
    final completer = Completer<Either<Failure, DashboardStats>>();
    when(() => useCase(forceRefresh: true)).thenAnswer((_) => completer.future);
    final bloc = DashboardBloc(getStatsUseCase: useCase);
    addTearDown(bloc.close);

    bloc.emit(DashboardLoaded(_stats(3)));
    bloc.add(const RefreshDashboard());
    await Future<void>.delayed(Duration.zero);
    bloc.add(const RefreshDashboard());
    await Future<void>.delayed(Duration.zero);

    verify(() => useCase(forceRefresh: true)).called(1);
    completer.complete(Right(_stats(5)));
    await Future<void>.delayed(Duration.zero);
    final state = bloc.state as DashboardLoaded;
    expect(state.stats.totalApplications, 5);
  });

  blocTest<DashboardBloc, DashboardState>(
    'RefreshDashboard is ignored while an initial load is still loading',
    seed: () => const DashboardLoading(),
    build: () {
      when(() => useCase(forceRefresh: true))
          .thenAnswer((_) async => Right(_stats(3)));
      return DashboardBloc(getStatsUseCase: useCase);
    },
    act: (bloc) => bloc.add(const RefreshDashboard()),
    expect: () => <DashboardState>[],
    verify: (_) {
      verifyNever(() => useCase(forceRefresh: true));
    },
  );
}
