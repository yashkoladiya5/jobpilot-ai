import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/dashboard/get_stats_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_event.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_state.dart';

/// The [DashboardBloc] manages the state of the user's main dashboard view.
/// It fetches and provides the statistical data required for the UI.
@injectable
class DashboardBloc extends Bloc<DashboardEvent, DashboardState> {
  final GetStatsUseCase getStatsUseCase;
  bool _loadInFlight = false;

  DashboardBloc({required this.getStatsUseCase})
      : super(const DashboardInitial()) {
    on<LoadDashboard>(_onLoadDashboard);
    on<RefreshDashboard>(_onLoadDashboard);
    on<ExportDashboardData>(_onExportDashboard);
  }

  Future<void> _onLoadDashboard(
    DashboardEvent event,
    Emitter<DashboardState> emit,
  ) async {
    // Ignore duplicate load/refresh events, including refreshes issued while
    // an export has temporarily switched the state to DashboardLoading.
    if (_loadInFlight || state is DashboardLoading) return;
    _loadInFlight = true;
    try {
      // Refreshes keep previously loaded stats visible instead of flashing a
      // full-screen loading state over populated content.
      final hasData = state is DashboardLoaded;
      if (!hasData) emit(const DashboardLoading());
      // A user-initiated refresh must bypass the repository TTL cache;
      // otherwise pull-to-refresh inside the cache window silently re-emits
      // the same stats without ever asking the backend.
      final result = event is RefreshDashboard
          ? await getStatsUseCase(forceRefresh: true)
          : await getStatsUseCase();
      if (emit.isDone) return;
      result.fold(
        (failure) {
          if (!hasData) emit(DashboardError(failure.userMessage));
        },
        (stats) => emit(DashboardLoaded(stats)),
      );
    } finally {
      _loadInFlight = false;
    }
  }

  /// Guards against two export taps racing each other: the second tap would
  /// otherwise emit a second DashboardLoading over an in-flight export.
  bool _exportInFlight = false;

  Future<void> _onExportDashboard(
    ExportDashboardData event,
    Emitter<DashboardState> emit,
  ) async {
    if (_exportInFlight) return;
    final currentState = state;
    if (currentState is! DashboardLoaded) return;

    _exportInFlight = true;
    emit(const DashboardLoading());
    var exportSucceeded = false;
    try {
      // Simulate an export processing delay
      await Future.delayed(const Duration(seconds: 2));
      if (emit.isDone) return;
      emit(DashboardExportSuccess(
        currentState.stats,
        'Data exported successfully to ${event.format} format'
      ));
      exportSucceeded = true;
    } catch (e) {
      if (!emit.isDone) {
        emit(DashboardError('Failed to export data: ${e.toString()}'));
      }
    } finally {
      _exportInFlight = false;
    }
    // Restore the loaded state (with fresh stats) only after a successful
    // export. A failed export keeps its error state, and a failed refresh
    // keeps the success state instead of replacing it with an error.
    if (exportSucceeded && !emit.isDone) {
      final result = await getStatsUseCase();
      if (!emit.isDone) {
        result.fold(
          (_) {},
          (stats) => emit(DashboardLoaded(stats)),
        );
      }
    }
  }

  /// True while dashboard statistics are loading.
  bool get isBusy => state is DashboardLoading;

  /// Forces a fresh dashboard load, bypassing any repository cache.
  Future<void> refresh() async => add(const RefreshDashboard());
}
