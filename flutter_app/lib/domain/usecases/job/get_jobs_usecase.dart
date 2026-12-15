import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

@injectable
class GetJobsUseCase {
  final JobRepository repository;
  GetJobsUseCase(this.repository);

  /// Loads applications newest-first so list screens render a stable order
  /// even when the backend returns an unpaged map iteration order.
  Future<Either<Failure, List<JobApplication>>> call() async {
    final result = await repository.getJobs();
    return result.map((jobs) {
      final ordered = List<JobApplication>.of(jobs)
        ..sort((a, b) => b.appliedDate.compareTo(a.appliedDate));
      return ordered;
    });
  }
}
