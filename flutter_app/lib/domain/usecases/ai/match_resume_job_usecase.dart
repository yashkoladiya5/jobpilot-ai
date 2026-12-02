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
    if (resumeId.trim().isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Please select a resume')),
      );
    }
    if (jobDescription.trim().isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Job description cannot be empty',
        )),
      );
    }
    return repository.matchResumeAndJob(resumeId, jobDescription.trim());
  }
}
