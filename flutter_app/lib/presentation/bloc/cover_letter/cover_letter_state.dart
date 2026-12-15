import 'package:jobpilot_ai/domain/entities/cover_letter.dart';

sealed class CoverLetterState {}

class CoverLetterInitial extends CoverLetterState {}

class CoverLetterGenerating extends CoverLetterState {}

class CoverLetterLoaded extends CoverLetterState {
  final CoverLetter coverLetter;
  CoverLetterLoaded(this.coverLetter);

  bool get isReady => coverLetter.isReady;
  int get wordCount => coverLetter.wordCount;
}

class CoverLettersLoaded extends CoverLetterState {
  final List<CoverLetter> coverLetters;
  CoverLettersLoaded(this.coverLetters);

  bool get isEmpty => coverLetters.isEmpty;
  int get count => coverLetters.length;
}

class CoverLetterError extends CoverLetterState {
  final String message;
  CoverLetterError(this.message);
}

/// Convenience predicates shared by cover-letter screens.
extension CoverLetterStateX on CoverLetterState {
  bool get isBusy => this is CoverLetterGenerating;

  String? get errorMessage => this is CoverLetterError
      ? ((this as CoverLetterError).message.trim().isEmpty
          ? 'Cover letter request failed.'
          : (this as CoverLetterError).message.trim())
      : null;

  /// The generated letter when one is loaded, otherwise null.
  CoverLetter? get coverLetterOrNull =>
      this is CoverLetterLoaded ? (this as CoverLetterLoaded).coverLetter : null;

  /// True when a list response has been received (even if empty).
  bool get hasList => this is CoverLettersLoaded;
}
