import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

@injectable
class CreateJobUseCase {
  final JobRepository repository;
  CreateJobUseCase(this.repository);

  /// Creates a job application, failing fast on blank required fields so the
  /// repository layer never receives invalid data.
  Future<Either<Failure, JobApplication>> call(CreateJobParams params) {
    if (params.companyName.trim().isEmpty || params.role.trim().isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Company name and role are required',
        )),
      );
    }
    return repository.createJob(params);
  }
}
