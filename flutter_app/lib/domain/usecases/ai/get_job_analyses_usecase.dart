import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetJobAnalysesUseCase {
  final AiRepository repository;

  GetJobAnalysesUseCase(this.repository);

  /// Returns analyses newest-first so freshly generated results surface at
  /// the top of list screens regardless of API ordering.
  Future<Either<Failure, List<JobAnalysis>>> call() async {
    final result = await repository.getJobAnalyses();
    return result.map((analyses) {
      final ordered = List<JobAnalysis>.of(analyses)
        ..sort((a, b) => b.analyzedAt.compareTo(a.analyzedAt));
      return ordered;
    });
  }
}
