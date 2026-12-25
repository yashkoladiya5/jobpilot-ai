import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

@injectable
class GetJobUseCase {
  final JobRepository repository;
  GetJobUseCase(this.repository);

  /// Fetches a single job application by id, rejecting blank ids early.
  Future<Either<Failure, JobApplication>> call(String id) {
    // Trim once and forward the cleaned id, matching the resume use cases;
    // passing the raw input would leak surrounding whitespace into the
    // repository lookup and could miss a valid job.
    final jobId = id.trim();
    if (jobId.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Job id is required')),
      );
    }
    return repository.getJobById(jobId);
  }
}
