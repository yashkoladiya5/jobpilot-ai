import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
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
    on<RefreshCareerInsights>(_onRefreshCareerInsights);
  }

  Future<void> _onLoadCareerInsights(
    LoadCareerInsights event,
    Emitter<CareerInsightsState> emit,
  ) async {
    if (state is CareerInsightsLoading) return;
    emit(CareerInsightsLoading());
    final result = await _getCareerInsightsUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(CareerInsightsError(failure.message)),
      (insight) => emit(CareerInsightsLoaded(insight)),
    );
  }

  Future<void> _onRefreshCareerInsights(
    RefreshCareerInsights event,
    Emitter<CareerInsightsState> emit,
  ) async {
    if (state is CareerInsightsLoading) return;
    emit(CareerInsightsLoading());
    final result = await _getCareerInsightsUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(CareerInsightsError(failure.message)),
      (insight) => emit(CareerInsightsLoaded(insight)),
    );
  }

  /// True while career insights are loading.
  bool get isBusy => state is CareerInsightsLoading;
}
