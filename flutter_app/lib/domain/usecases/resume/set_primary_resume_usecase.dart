import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';

@injectable
class SetPrimaryResumeUseCase {
  final ResumeRepository _repository;
  SetPrimaryResumeUseCase(this._repository);

  /// Marks a resume as primary, rejecting blank ids early.
  Future<Either<Failure, Resume>> call(String id) {
    final resumeId = id.trim();
    if (resumeId.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Resume id is required')),
      );
    }
    return _repository.setPrimaryResume(resumeId);
  }
}
