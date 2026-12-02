import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';
import 'package:jobpilot_ai/domain/usecases/ai/match_resume_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';

@injectable
class AiMatchBloc extends Bloc<AiMatchEvent, AiMatchState> {
  final MatchResumeJobUseCase _matchResumeJobUseCase;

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
    emit(AiMatchMatching());
    final result = await _matchResumeJobUseCase(
      event.resumeId,
      event.jobDescription,
    );
    result.fold(
      (failure) => emit(AiMatchError(failure.message)),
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
}
