import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetResumeAnalysesUseCase {
  final AiRepository repository;

  GetResumeAnalysesUseCase(this.repository);

  /// Returns analyses newest-first for consistent list ordering.
  Future<Either<Failure, List<ResumeAnalysis>>> call() async {
    final result = await repository.getResumeAnalyses();
    return result.map((analyses) {
      final ordered = List<ResumeAnalysis>.of(analyses)
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      return ordered;
    });
  }
}
