import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetCoverLettersUseCase {
  final AiRepository repository;

  GetCoverLettersUseCase(this.repository);

  /// Returns saved letters newest-first so the latest draft is easy to find.
  Future<Either<Failure, List<CoverLetter>>> call() async {
    final result = await repository.getCoverLetters();
    return result.map((letters) {
      final ordered = List<CoverLetter>.of(letters)
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      return ordered;
    });
  }
}
