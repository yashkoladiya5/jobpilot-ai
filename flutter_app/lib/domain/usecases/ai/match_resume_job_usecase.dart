import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class MatchResumeJobUseCase {
  final AiRepository repository;

  MatchResumeJobUseCase(this.repository);

  /// Matches a resume against a raw job description, failing fast when
  /// either input is blank to avoid wasted AI processing quota.
  Future<Either<Failure, Map<String, dynamic>>> call(
      String resumeId, String jobDescription) {
    final id = resumeId.trim();
    final description = jobDescription.trim();
    if (id.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Please select a resume')),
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
    return repository.matchResumeAndJob(id, description);
  }
}
