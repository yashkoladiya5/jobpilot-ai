import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

@injectable
class UpdateJobUseCase {
  final JobRepository repository;
  UpdateJobUseCase(this.repository);

  /// Updates a job application, rejecting blank ids or required fields
  /// before the request reaches the network layer.
  Future<Either<Failure, JobApplication>> call(
      String id, UpdateJobParams params) {
    final jobId = id.trim();
    if (jobId.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Job id is required')),
      );
    }
    final hasBlankCompany = params.companyName?.trim().isEmpty == true;
    final hasBlankRole = params.role?.trim().isEmpty == true;
    if (hasBlankCompany || hasBlankRole) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Company name and role cannot be blank',
        )),
      );
    }
    return repository.updateJob(jobId, params);
  }
}
