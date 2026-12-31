import 'package:bloc_test/bloc_test.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CareerInsight _insight({List<String> gaps = const []}) => CareerInsight(
      careerScore: 80,
      interviewReadiness: 70,
      resumeStrength: 90,
      jobMatchQuality: 60,
      applicationSuccessRate: 50,
      skillGaps: gaps,
      recommendations: const [],
      history: const [],
    );

void main() {
  group('CareerInsightsStateX helpers', () {
    test('isBusy is true only while loading', () {
      expect(CareerInsightsInitial().isBusy, isFalse);
      expect(CareerInsightsLoading().isBusy, isTrue);
      expect(CareerInsightsLoaded(_insight()).isBusy, isFalse);
      expect(CareerInsightsError('boom').isBusy, isFalse);
    });

    test('insightOrNull exposes the loaded insight only', () {
      final insight = _insight();
      expect(CareerInsightsLoaded(insight).insightOrNull, same(insight));
      expect(CareerInsightsInitial().insightOrNull, isNull);
      expect(CareerInsightsLoading().insightOrNull, isNull);
      expect(CareerInsightsError('boom').insightOrNull, isNull);
    });

    test('errorMessage trims and falls back for blank error copy', () {
      expect(CareerInsightsInitial().errorMessage, isNull);
      expect(CareerInsightsLoading().errorMessage, isNull);
      expect(CareerInsightsLoaded(_insight()).errorMessage, isNull);
      expect(CareerInsightsError('  AI unavailable  ').errorMessage,
          'AI unavailable');
      expect(CareerInsightsError('   ').errorMessage,
          'Could not load career insights.');
    });
  });

  group('CareerInsightsLoaded helpers', () {
    test('delegates overallHealth and hasSkillGaps to the insight', () {
      final withGaps = CareerInsightsLoaded(_insight(gaps: const ['SQL']));
      final withoutGaps = CareerInsightsLoaded(_insight());

      expect(withGaps.overallHealth, 70);
      expect(withGaps.hasSkillGaps, isTrue);
      expect(withoutGaps.hasSkillGaps, isFalse);
    });
  });

  group('CareerInsightsBloc guards', () {
    late _MockAiRepository repository;

    setUp(() => repository = _MockAiRepository());

    test('isBusy mirrors the loading state', () {
      final bloc = CareerInsightsBloc(GetCareerInsightsUseCase(repository));
      addTearDown(bloc.close);
      expect(bloc.isBusy, isFalse);
    });

    blocTest<CareerInsightsBloc, CareerInsightsState>(
      'skips a concurrent load while already loading',
      setUp: () => repository = _MockAiRepository(),
      build: () => CareerInsightsBloc(GetCareerInsightsUseCase(repository)),
      seed: () => CareerInsightsLoading(),
      act: (bloc) => bloc.add(const LoadCareerInsights()),
      expect: () => <CareerInsightsState>[],
      verify: (_) {
        verifyNever(() => repository.getCareerInsights());
      },
    );
  });
}
