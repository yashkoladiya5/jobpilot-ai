import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_interview_usecase.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

void main() {
  test('rejects blank job ids without calling the repository', () async {
    final repository = _MockAiRepository();
    final result = await GenerateInterviewUseCase(repository).call('   ');
    expect(result, isA<Left<Failure, InterviewSession>>());
    verifyNever(() => repository.generateInterviewQuestions(any()));
  });

  test('trims and forwards a valid job id', () async {
    final repository = _MockAiRepository();
    final session = InterviewSession(
      id: 's1',
      companyName: 'Acme',
      role: 'Engineer',
      status: 'in_progress',
      totalQuestions: 0,
      answeredQuestions: 0,
      questions: const [],
      createdAt: DateTime.utc(2026, 1, 1),
    );
    when(() => repository.generateInterviewQuestions('job-1'))
        .thenAnswer((_) async => Right(session));

    final result = await GenerateInterviewUseCase(repository).call('  job-1  ');
    expect(result.fold((_) => null, (value) => value), session);
  });
}
