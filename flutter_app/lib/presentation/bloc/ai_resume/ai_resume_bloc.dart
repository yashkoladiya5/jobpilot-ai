import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analysis_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';

@injectable
class AiResumeBloc extends Bloc<AiResumeEvent, AiResumeState> {
  final AnalyzeResumeUseCase _analyzeResumeUseCase;
  final GetResumeAnalysisUseCase _getResumeAnalysisUseCase;
  final GetResumeAnalysesUseCase _getResumeAnalysesUseCase;

  AiResumeBloc(
    this._analyzeResumeUseCase,
    this._getResumeAnalysisUseCase,
    this._getResumeAnalysesUseCase,
  ) : super(AiResumeInitial()) {
    on<LoadResumeAnalyses>(_onLoadResumeAnalyses);
    on<LoadResumeAnalysis>(_onLoadAnalysis);
    on<LoadAllResumeAnalyses>(_onLoadResumeAnalyses);
    on<AnalyzeResume>(_onAnalyze);
  }

  Future<void> _onLoadResumeAnalyses(
    AiResumeEvent event,
    Emitter<AiResumeState> emit,
  ) async {
    if (state is AiResumeAnalyzing) return;
    emit(AiResumeAnalyzing());
    final result = await _getResumeAnalysesUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiResumeError(failure.userMessage)),
      (analyses) => emit(AiResumeAnalysesLoaded(analyses)),
    );
  }

  Future<void> _onLoadAnalysis(
    LoadResumeAnalysis event,
    Emitter<AiResumeState> emit,
  ) async {
    final id = event.resumeId.trim();
    if (id.isEmpty) {
      emit(AiResumeError('Resume id is required'));
      return;
    }
    if (state is AiResumeAnalyzing) return;
    emit(AiResumeAnalyzing());
    final result = await _getResumeAnalysisUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiResumeError(failure.userMessage)),
      (analysis) => emit(AiResumeLoaded(analysis)),
    );
  }

  Future<void> _onAnalyze(
    AnalyzeResume event,
    Emitter<AiResumeState> emit,
  ) async {
    if (state is AiResumeAnalyzing) return;
    final id = event.resumeId.trim();
    if (id.isEmpty) {
      emit(AiResumeError('Select a resume to analyze'));
      return;
    }
    emit(AiResumeAnalyzing());
    final result = await _analyzeResumeUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiResumeError(failure.userMessage)),
      (analysis) => emit(AiResumeLoaded(analysis)),
    );
  }

  /// True while an AI resume analysis request is in flight.
  bool get isBusy => state is AiResumeAnalyzing;

  /// Reloads the saved analyses without constructing an event in the UI.
  Future<void> refresh() async => add(const LoadResumeAnalyses());
}
