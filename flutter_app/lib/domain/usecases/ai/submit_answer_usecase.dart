import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@injectable
class SubmitAnswerUseCase {
  final AiRepository repository;

  SubmitAnswerUseCase(this.repository);

  static const _minAnswerLength = 10;
  static const _maxAnswerLength = 5000;

  Future<Either<Failure, Map<String, dynamic>>> call(
      String questionId, String answer) {
    final id = questionId.trim();
    final text = answer.trim();
    if (id.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Question id is required',
        )),
      );
    }
    if (text.length < _minAnswerLength) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Write a longer answer before submitting',
        )),
      );
    }
    if (text.length > _maxAnswerLength) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Answer is too long. Keep it under 5000 characters.',
        )),
      );
    }
    return repository.submitAnswer(id, text);
  }
}
