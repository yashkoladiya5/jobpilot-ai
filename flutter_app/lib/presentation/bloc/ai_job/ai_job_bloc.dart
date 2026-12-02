import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';

@injectable
class AiJobBloc extends Bloc<AiJobEvent, AiJobState> {
  final AnalyzeJobUseCase _analyzeJobUseCase;
  final GetJobAnalysisUseCase _getJobAnalysisUseCase;
  final GetJobAnalysesUseCase _getJobAnalysesUseCase;

  AiJobBloc(
    this._analyzeJobUseCase,
    this._getJobAnalysisUseCase,
    this._getJobAnalysesUseCase,
  ) : super(AiJobInitial()) {
    on<LoadJobAnalyses>(_onLoadJobAnalyses);
    on<AnalyzeJobDescription>(_onAnalyze);
    on<LoadJobAnalysis>(_onLoad);
    on<LoadAllJobAnalyses>(_onLoadAll);
  }

  Future<void> _onLoadJobAnalyses(
    LoadJobAnalyses event,
    Emitter<AiJobState> emit,
  ) async {
    emit(AiJobAnalyzing());
    final result = await _getJobAnalysesUseCase();
    result.fold(
      (failure) => emit(AiJobError(failure.message)),
      (analyses) => emit(AiJobAnalysesLoaded(analyses)),
    );
  }

  Future<void> _onAnalyze(
    AnalyzeJobDescription event,
    Emitter<AiJobState> emit,
  ) async {
    emit(AiJobAnalyzing());
    final result = await _analyzeJobUseCase(event.description);
    result.fold(
      (failure) => emit(AiJobError(failure.message)),
      (analysis) => emit(AiJobLoaded(analysis)),
    );
  }

  Future<void> _onLoad(
    LoadJobAnalysis event,
    Emitter<AiJobState> emit,
  ) async {
    emit(AiJobAnalyzing());
    final result = await _getJobAnalysisUseCase(event.analysisId);
    result.fold(
      (failure) => emit(AiJobError(failure.message)),
      (analysis) => emit(AiJobLoaded(analysis)),
    );
  }

  Future<void> _onLoadAll(
    LoadAllJobAnalyses event,
    Emitter<AiJobState> emit,
  ) async {
    emit(AiJobAnalyzing());
    final result = await _getJobAnalysesUseCase();
    result.fold(
      (failure) => emit(AiJobError(failure.message)),
      (analyses) => emit(AiJobAnalysesLoaded(analyses)),
    );
  }
}
