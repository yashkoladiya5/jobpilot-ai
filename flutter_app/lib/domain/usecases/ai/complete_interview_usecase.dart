import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class CompleteInterviewUseCase {
  final AiRepository repository;

  CompleteInterviewUseCase(this.repository);

  /// Delegates to the AI repository after failing fast on blank inputs.
  Future<Either<Failure, InterviewResult>> call(String sessionId) async {
    // Trim once and forward the cleaned id, matching the sibling interview
    // use cases; passing the raw input through would leak surrounding
    // whitespace into the repository call.
    final id = sessionId.trim();
    if (id.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Session id is required')),
      );
    }
    return repository.completeInterview(id);
  }
}
