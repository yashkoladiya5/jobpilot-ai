import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

@injectable
class DeleteJobUseCase {
  final JobRepository repository;
  DeleteJobUseCase(this.repository);

  /// Deletes a job application by id, rejecting blank ids early.
  Future<Either<Failure, void>> call(String id) {
    if (id.trim().isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Job id is required')),
      );
    }
    return repository.deleteJob(id);
  }
}
