import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GenerateCoverLetterUseCase {
  final AiRepository repository;

  GenerateCoverLetterUseCase(this.repository);

  Future<Either<Failure, CoverLetter>> call(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) {
    final id = resumeId.trim();
    final description = jobDescription.trim();
    if (id.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Resume id is required')),
      );
    }
    if (description.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Job description cannot be empty',
        )),
      );
    }
    if (description.length > 20000) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Job description is too long (20,000 characters max)',
        )),
      );
    }
    final cleanJobId = jobId?.trim();
    final cleanTone = tone?.trim();
    return repository.generateCoverLetter(
      id,
      description,
      jobId: (cleanJobId == null || cleanJobId.isEmpty) ? null : cleanJobId,
      tone: (cleanTone == null || cleanTone.isEmpty) ? null : cleanTone,
    );
  }
}
