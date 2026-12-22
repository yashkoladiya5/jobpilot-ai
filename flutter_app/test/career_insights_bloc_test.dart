import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CareerInsight buildInsight() => CareerInsight(
      careerScore: 82,
      interviewReadiness: 75,
      resumeStrength: 90,
      jobMatchQuality: 85,
      applicationSuccessRate: 60,
      skillGaps: const ['Kubernetes'],
      recommendations: const ['Practice system design'],
      history: const [],
    );

void main() {
  late _MockAiRepository repository;
  late CareerInsightsBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = CareerInsightsBloc(GetCareerInsightsUseCase(repository));
  });

  tearDown(() {
    bloc.close();
  });

  test('initial state is CareerInsightsInitial', () {
    expect(bloc.state, isA<CareerInsightsInitial>());
  });

  blocTest<CareerInsightsBloc, CareerInsightsState>(
    'LoadCareerInsights emits the loaded insight',
    setUp: () {
      when(() => repository.getCareerInsights())
          .thenAnswer((_) async => Right(buildInsight()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadCareerInsights()),
    expect: () => [
      isA<CareerInsightsLoading>(),
      isA<CareerInsightsLoaded>()
          .having((s) => s.insight.careerScore, 'score', 82)
          .having((s) => s.hasSkillGaps, 'hasSkillGaps', true),
    ],
  );

  blocTest<CareerInsightsBloc, CareerInsightsState>(
    'LoadCareerInsights maps a repository failure to an error state',
    setUp: () {
      when(() => repository.getCareerInsights()).thenAnswer(
        (_) async =>
            const Left(Failure.serverFailure(message: 'AI unavailable')),
      );
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadCareerInsights()),
    expect: () => [
      isA<CareerInsightsLoading>(),
      isA<CareerInsightsError>()
          .having((s) => s.message, 'message', 'AI unavailable'),
    ],
  );

  blocTest<CareerInsightsBloc, CareerInsightsState>(
    'RefreshCareerInsights reuses the load handler',
    setUp: () {
      when(() => repository.getCareerInsights())
          .thenAnswer((_) async => Right(buildInsight()));
    },
    build: () => bloc,
    act: (bloc) => bloc.add(const RefreshCareerInsights()),
    expect: () => [
      isA<CareerInsightsLoading>(),
      isA<CareerInsightsLoaded>(),
    ],
  );
}