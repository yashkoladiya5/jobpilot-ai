import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetInterviewSessionsUseCase {
  final AiRepository repository;

  GetInterviewSessionsUseCase(this.repository);

  /// Returns sessions newest-first for consistent list ordering.
  Future<Either<Failure, List<InterviewSession>>> call() async {
    final result = await repository.getInterviewSessions();
    return result.map((sessions) {
      final ordered = List<InterviewSession>.of(sessions)
        ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      return ordered;
    });
  }
}
