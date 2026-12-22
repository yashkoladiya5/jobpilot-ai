import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';

@injectable
class AiJobBloc extends Bloc<AiJobEvent, AiJobState> {
  final AnalyzeJobUseCase _analyzeJobUseCase;
  final GetJobAnalysisUseCase _getJobAnalysisUseCase;
  final GetJobAnalysesUseCase _getJobAnalysesUseCase;

  static const _minDescriptionLength = 30;
  static const _maxDescriptionLength = 50000;

  AiJobBloc(
    this._analyzeJobUseCase,
    this._getJobAnalysisUseCase,
    this._getJobAnalysesUseCase,
  ) : super(AiJobInitial()) {
    on<LoadJobAnalyses>(_onLoadJobAnalyses);
    on<AnalyzeJobDescription>(_onAnalyze);
    on<LoadJobAnalysis>(_onLoad);
    // Both events request the same list; share one handler instead of two
    // copies that can drift apart.
    on<LoadAllJobAnalyses>(_onLoadJobAnalyses);
  }

  Future<void> _onLoadJobAnalyses(
    AiJobEvent event,
    Emitter<AiJobState> emit,
  ) async {
    if (state is AiJobAnalyzing) return;
    emit(AiJobAnalyzing());
    final result = await _getJobAnalysesUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiJobError(failure.userMessage)),
      (analyses) => emit(AiJobAnalysesLoaded(analyses)),
    );
  }

  Future<void> _onAnalyze(
    AnalyzeJobDescription event,
    Emitter<AiJobState> emit,
  ) async {
    if (state is AiJobAnalyzing) return;
    final description = event.description.trim();
    if (description.isEmpty) {
      emit(AiJobError('Paste a job description before analyzing'));
      return;
    }
    if (description.length < _minDescriptionLength) {
      emit(AiJobError(
        'Job description looks too short. Paste the full description first.',
      ));
      return;
    }
    if (description.length > _maxDescriptionLength) {
      emit(AiJobError(
        'Job description is too long. Trim it below 50,000 characters.',
      ));
      return;
    }
    emit(AiJobAnalyzing());
    final result = await _analyzeJobUseCase(description);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiJobError(failure.userMessage)),
      (analysis) => emit(AiJobLoaded(analysis)),
    );
  }

  Future<void> _onLoad(
    LoadJobAnalysis event,
    Emitter<AiJobState> emit,
  ) async {
    final id = event.analysisId.trim();
    if (id.isEmpty) {
      emit(AiJobError('Analysis id is required'));
      return;
    }
    if (state is AiJobAnalyzing) return;
    emit(AiJobAnalyzing());
    final result = await _getJobAnalysisUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiJobError(failure.userMessage)),
      (analysis) => emit(AiJobLoaded(analysis)),
    );
  }

  /// True while an AI job analysis request is in flight.
  bool get isBusy => state is AiJobAnalyzing;

  /// Reloads the saved analyses without constructing an event in the UI.
  Future<void> refresh() async => add(const LoadJobAnalyses());
}
