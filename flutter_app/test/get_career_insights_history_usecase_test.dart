import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_history_usecase.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CareerInsight buildInsight({double score = 70}) => CareerInsight(
      careerScore: score,
      interviewReadiness: 65,
      resumeStrength: 80,
      jobMatchQuality: 75,
      applicationSuccessRate: 50,
      skillGaps: const ['Kubernetes'],
      recommendations: const ['Practice system design'],
      history: const [],
    );

void main() {
  late _MockAiRepository repository;
  late GetCareerInsightsHistoryUseCase useCase;

  setUp(() {
    repository = _MockAiRepository();
    useCase = GetCareerInsightsHistoryUseCase(repository);
  });

  test('delegates to the repository and returns the history', () async {
    final history = [buildInsight(), buildInsight(score: 80)];
    when(() => repository.getCareerInsightsHistory())
        .thenAnswer((_) async => Right(history));

    final result = await useCase();

    expect(result, Right(history));
    verify(() => repository.getCareerInsightsHistory()).called(1);
  });

  test('propagates repository failures unchanged', () async {
    when(() => repository.getCareerInsightsHistory()).thenAnswer(
      (_) async =>
          const Left(Failure.serverFailure(message: 'AI unavailable')),
    );

    final result = await useCase();

    expect(
      result,
      isA<Left<Failure, List<CareerInsight>>>().having(
        (left) => left.value.userMessage,
        'message',
        'AI unavailable',
      ),
    );
  });
}