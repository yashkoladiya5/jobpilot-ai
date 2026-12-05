import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';

@injectable
class GetResumesUseCase {
  final ResumeRepository repository;
  GetResumesUseCase(this.repository);

  /// Loads resumes ordered primary-first, then newest-first so the default
  /// AI-matching resume is always the first row in list views.
  Future<Either<Failure, List<Resume>>> call() async {
    final result = await repository.getResumes();
    return result.map((resumes) {
      final ordered = List<Resume>.of(resumes);
      ordered.sort((a, b) {
        final aPrimary = a.isPrimary ?? false;
        final bPrimary = b.isPrimary ?? false;
        if (aPrimary != bPrimary) return aPrimary ? -1 : 1;
        final aCreated = a.createdAt;
        final bCreated = b.createdAt;
        if (aCreated == null || bCreated == null) return 0;
        return bCreated.compareTo(aCreated);
      });
      return ordered;
    });
  }
}
