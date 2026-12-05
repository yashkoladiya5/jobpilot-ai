import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetCoverLetterUseCase {
  final AiRepository repository;

  GetCoverLetterUseCase(this.repository);

  /// Delegates to the AI repository after failing fast on blank inputs.
  Future<Either<Failure, CoverLetter>> call(String id) async {
    final coverLetterId = id.trim();
    if (coverLetterId.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Cover letter id is required',
        )),
      );
    }
    return repository.getCoverLetter(coverLetterId);
  }
}
