import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';
import 'package:jobpilot_ai/domain/usecases/ai/match_resume_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';

@injectable
class AiMatchBloc extends Bloc<AiMatchEvent, AiMatchState> {
  final MatchResumeJobUseCase _matchResumeJobUseCase;

  static const _minDescriptionLength = 30;

  AiMatchBloc(this._matchResumeJobUseCase) : super(AiMatchInitial()) {
    on<LoadMatches>(_onLoadMatches);
    on<MatchResumeToJob>(_onMatch);
  }

  Future<void> _onLoadMatches(
    LoadMatches event,
    Emitter<AiMatchState> emit,
  ) async {
    // Historical match results are surfaced through the job analyses list;
    // clearing to the form keeps this screen's entry state predictable.
    emit(AiMatchInitial());
  }

  Future<void> _onMatch(
    MatchResumeToJob event,
    Emitter<AiMatchState> emit,
  ) async {
    if (state is AiMatchMatching) return;
    final resumeId = event.resumeId.trim();
    final description = event.jobDescription.trim();
    if (resumeId.isEmpty) {
      emit(AiMatchError('Select a resume before matching'));
      return;
    }
    if (description.isEmpty) {
      emit(AiMatchError('Paste a job description before matching'));
      return;
    }
    // Mirror the job-analysis guard so a one-word description never burns a
    // paid AI call on input the matcher cannot score meaningfully.
    if (description.length < _minDescriptionLength) {
      emit(AiMatchError(
        'Job description looks too short. Paste the full description first.',
      ));
      return;
    }
    if (description.length > 50000) {
      emit(AiMatchError(
        'Job description is too long. Trim it below 50,000 characters.',
      ));
      return;
    }
    emit(AiMatchMatching());
    final result = await _matchResumeJobUseCase(resumeId, description);
    // Guard against emitting after the bloc is closed while matching.
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AiMatchError(failure.userMessage)),
      (data) {
        try {
          emit(AiMatchLoaded(MatchResult.fromJson(data)));
        } catch (_) {
          emit(AiMatchError(
            'Could not parse the match result. Please try again.',
          ));
        }
      },
    );
  }

  /// True while a match request is running.
  bool get isBusy => state is AiMatchMatching;

  /// True when a match result is available to render.
  bool get hasResult => state is AiMatchLoaded;

  /// True while a match request is running or a result is available.
  MatchResult? get currentResult => state.resultOrNull;
}
