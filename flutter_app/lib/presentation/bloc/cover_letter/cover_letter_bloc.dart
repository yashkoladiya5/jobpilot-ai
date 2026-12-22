import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letters_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_event.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_state.dart';

/// Manages the state for cover letter generation and viewing operations.
@injectable
class CoverLetterBloc extends Bloc<CoverLetterEvent, CoverLetterState> {
  final GenerateCoverLetterUseCase _generateUseCase;
  final GetCoverLetterUseCase _getUseCase;
  final GetCoverLettersUseCase _getListUseCase;

  CoverLetterBloc(
    this._generateUseCase,
    this._getUseCase,
    this._getListUseCase,
  ) : super(CoverLetterInitial()) {
    on<GenerateCoverLetter>(_onGenerate);
    on<LoadCoverLetters>(_onLoadList);
    on<LoadCoverLetter>(_onLoad);
  }

  Future<void> _onGenerate(
    GenerateCoverLetter event,
    Emitter<CoverLetterState> emit,
  ) async {
    if (state is CoverLetterGenerating) return;
    // Validate before entering the generating state so invalid input never
    // flashes a loading spinner before the error appears.
    final resumeId = event.resumeId.trim();
    final jobDescription = event.jobDescription.trim();
    if (resumeId.isEmpty) {
      emit(CoverLetterError('Select a resume before generating a cover letter'));
      return;
    }
    if (jobDescription.isEmpty) {
      emit(CoverLetterError('Paste a job description to generate a cover letter'));
      return;
    }
    emit(CoverLetterGenerating());
    final result = await _generateUseCase(
      resumeId,
      jobDescription,
      jobId: event.jobId,
      tone: event.tone,
    );
    // The bloc may be closed while the AI request is in flight; emitting after
    // close throws a StateError, so bail out before touching the emitter.
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(CoverLetterError(failure.userMessage)),
      (coverLetter) => emit(CoverLetterLoaded(coverLetter)),
    );
  }

  Future<void> _onLoadList(
    LoadCoverLetters event,
    Emitter<CoverLetterState> emit,
  ) async {
    if (state is CoverLetterGenerating) return;
    emit(CoverLetterGenerating());
    final result = await _getListUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(CoverLetterError(failure.userMessage)),
      (coverLetters) => emit(CoverLettersLoaded(coverLetters)),
    );
  }

  Future<void> _onLoad(
    LoadCoverLetter event,
    Emitter<CoverLetterState> emit,
  ) async {
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(CoverLetterError('Cover letter id is required'));
      return;
    }
    if (state is CoverLetterGenerating) return;
    emit(CoverLetterGenerating());
    final result = await _getUseCase(id);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(CoverLetterError(failure.userMessage)),
      (coverLetter) => emit(CoverLetterLoaded(coverLetter)),
    );
  }

  /// True while a letter is being generated.
  bool get isBusy => state is CoverLetterGenerating;

  /// True when a list of saved letters has been received.
  bool get hasLetters => state is CoverLettersLoaded;

  /// Reloads the saved letters without constructing an event in the UI.
  Future<void> refreshLetters() async => add(const LoadCoverLetters());
}
