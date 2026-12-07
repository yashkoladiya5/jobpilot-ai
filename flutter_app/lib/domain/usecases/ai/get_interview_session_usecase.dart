import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class GetInterviewSessionUseCase {
  final AiRepository repository;

  GetInterviewSessionUseCase(this.repository);

  /// Delegates to the AI repository after failing fast on blank inputs.
  Future<Either<Failure, InterviewSession>> call(String sessionId) async {
    final id = sessionId.trim();
    if (id.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Session id is required')),
      );
    }
    return repository.getInterviewSession(id);
  }
}
