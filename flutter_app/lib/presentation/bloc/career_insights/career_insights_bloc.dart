import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_state.dart';

@injectable
class CareerInsightsBloc
    extends Bloc<CareerInsightsEvent, CareerInsightsState> {
  final GetCareerInsightsUseCase _getCareerInsightsUseCase;

  CareerInsightsBloc(this._getCareerInsightsUseCase)
      : super(CareerInsightsInitial()) {
    on<LoadCareerInsights>(_onLoadCareerInsights);
    // Initial load and explicit refresh share one implementation so their
    // loading guards and error mapping cannot drift apart.
    on<RefreshCareerInsights>(_onLoadCareerInsights);
  }

  Future<void> _onLoadCareerInsights(
    CareerInsightsEvent event,
    Emitter<CareerInsightsState> emit,
  ) async {
    if (state is CareerInsightsLoading) return;
    emit(CareerInsightsLoading());
    final result = await _getCareerInsightsUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(CareerInsightsError(failure.userMessage)),
      (insight) => emit(CareerInsightsLoaded(insight)),
    );
  }

  /// True while career insights are loading.
  bool get isBusy => state is CareerInsightsLoading;

  /// Re-requests insights without constructing an event in the UI.
  Future<void> refresh() async => add(const RefreshCareerInsights());
}
