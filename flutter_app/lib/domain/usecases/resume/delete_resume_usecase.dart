import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';

@injectable
class DeleteResumeUseCase {
  final ResumeRepository repository;
  DeleteResumeUseCase(this.repository);

  /// Deletes a resume by id, rejecting blank ids before the network call.
  Future<Either<Failure, void>> call(String id) {
    final resumeId = id.trim();
    if (resumeId.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Resume id is required')),
      );
    }
    return repository.deleteResume(resumeId);
  }
}
