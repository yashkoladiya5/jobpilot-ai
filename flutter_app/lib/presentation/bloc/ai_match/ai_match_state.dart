import 'package:jobpilot_ai/domain/entities/match_result.dart';

sealed class AiMatchState {}

class AiMatchInitial extends AiMatchState {}

class AiMatchMatching extends AiMatchState {}

class AiMatchLoaded extends AiMatchState {
  final MatchResult result;
  AiMatchLoaded(this.result);
}

class AiMatchError extends AiMatchState {
  final String message;
  AiMatchError(this.message);
}

/// Convenience predicates shared by the matching screen.
extension AiMatchStateX on AiMatchState {
  bool get isBusy => this is AiMatchMatching;

  bool get hasResult => this is AiMatchLoaded;

  String? get errorMessage => this is AiMatchError
      ? ((this as AiMatchError).message.trim().isEmpty
          ? 'Matching failed. Please try again.'
          : (this as AiMatchError).message.trim())
      : null;

  /// Result when matching finished, null in every other state.
  MatchResult? get resultOrNull =>
      this is AiMatchLoaded ? (this as AiMatchLoaded).result : null;

  /// True when the last attempt failed and a retry makes sense.
  bool get canRetry => this is AiMatchError;
}
