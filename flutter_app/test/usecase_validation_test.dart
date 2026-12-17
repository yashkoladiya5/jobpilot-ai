import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/match_resume_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/submit_answer_usecase.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

void main() {
  late _MockAiRepository repository;

  setUp(() {
    repository = _MockAiRepository();
  });

  group('AnalyzeResumeUseCase', () {
    test('rejects a blank resume id without calling the repository', () async {
      final result = await AnalyzeResumeUseCase(repository).call('   ');
      expect(result, isA<Left<Failure, Object>>());
      verifyNever(() => repository.analyzeResume(any()));
    });
  });

  group('GetJobAnalysisUseCase', () {
    test('rejects a blank analysis id', () async {
      final result = await GetJobAnalysisUseCase(repository).call('');
      expect(result, isA<Left<Failure, Object>>());
    });
  });

  group('MatchResumeJobUseCase', () {
    test('rejects blank ids and oversized descriptions', () async {
      final useCase = MatchResumeJobUseCase(repository);
      expect(await useCase('  ', 'A role description'), isA<Left<Failure, Object>>());
      expect(await useCase('res-1', '   '), isA<Left<Failure, Object>>());
      expect(
        await useCase('res-1', 'x' * 20001),
        isA<Left<Failure, Object>>(),
      );
      verifyNever(() => repository.matchResumeAndJob(any(), any()));
    });

    test('trims both inputs before calling the repository', () async {
      when(() => repository.matchResumeAndJob('res-1', 'Mobile Engineer'))
          .thenAnswer((_) async => const Right({'matchScore': 90}));

      final result = await MatchResumeJobUseCase(repository)
          .call('  res-1  ', '  Mobile Engineer  ');
      expect(result.fold((_) => null, (value) => value), {'matchScore': 90});
    });
  });

  group('SubmitAnswerUseCase', () {
    test('rejects empty question ids and short answers', () async {
      final useCase = SubmitAnswerUseCase(repository);
      expect(await useCase('', 'a reasonable long answer'), isA<Left<Failure, Object>>());
      expect(await useCase('q1', 'too short'), isA<Left<Failure, Object>>());
      verifyNever(() => repository.submitAnswer(any(), any()));
    });

    test('trims and forwards a valid answer', () async {
      when(() => repository.submitAnswer('q1', 'A detailed answer body'))
          .thenAnswer((_) async => const Right({'accepted': true}));

      final result = await SubmitAnswerUseCase(repository)
          .call(' q1 ', '  A detailed answer body  ');
      expect(result.fold((_) => null, (value) => value), {'accepted': true});
    });
  });
}
