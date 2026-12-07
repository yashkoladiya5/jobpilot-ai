import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class AnalyzeJobUseCase {
  final AiRepository repository;

  AnalyzeJobUseCase(this.repository);

  static const _minDescriptionLength = 30;

  Future<Either<Failure, JobAnalysis>> call(String jobDescription,
      {String? jobId}) {
    final description = jobDescription.trim();
    if (description.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Job description cannot be empty',
        )),
      );
    }
    if (description.length < _minDescriptionLength) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Job description looks too short. Paste the full text first.',
        )),
      );
    }
    final cleanJobId = jobId?.trim();
    return repository.analyzeJobDescription(
      description,
      jobId: (cleanJobId == null || cleanJobId.isEmpty) ? null : cleanJobId,
    );
  }
}
