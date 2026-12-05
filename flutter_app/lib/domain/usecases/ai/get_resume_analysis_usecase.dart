import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetResumeAnalysisUseCase {
  final AiRepository repository;

  GetResumeAnalysisUseCase(this.repository);

  /// Loads the stored analysis for a resume after failing fast on blank ids.
  Future<Either<Failure, ResumeAnalysis>> call(String resumeId) {
    final id = resumeId.trim();
    if (id.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Resume id is required',
        )),
      );
    }
    return repository.getResumeAnalysis(id);
  }
}
