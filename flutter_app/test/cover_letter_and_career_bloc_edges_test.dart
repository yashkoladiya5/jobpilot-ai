import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_career_insights_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letters_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_state.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_event.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CoverLetter _letter({String id = 'cl-1', String text = 'Dear team,'}) =>
    CoverLetter(
      id: id,
      resumeId: 'r1',
      resumeFileName: 'resume.pdf',
      jobDescription: 'Engineer',
      tone: 'professional',
      coverLetterText: text,
      status: 'COMPLETED',
      createdAt: DateTime.utc(2026),
    );

CareerInsight _insight(int score) => CareerInsight(
      careerScore: score.toDouble(),
      interviewReadiness: score.toDouble(),
      resumeStrength: score.toDouble(),
      jobMatchQuality: score.toDouble(),
      applicationSuccessRate: score.toDouble(),
      skillGaps: const [],
      recommendations: const [],
      history: const [],
    );

void main() {
  late _MockAiRepository repository;

  setUp(() {
    repository = _MockAiRepository();
  });

  group('CoverLetterBloc edge paths', () {
    late CoverLetterBloc bloc;

    setUp(() {
      bloc = CoverLetterBloc(
        GenerateCoverLetterUseCase(repository),
        GetCoverLetterUseCase(repository),
        GetCoverLettersUseCase(repository),
      );
    });

    tearDown(() => bloc.close());

    blocTest<CoverLetterBloc, CoverLetterState>(
      'LoadCoverLetter rejects a blank id',
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadCoverLetter('   ')),
      expect: () => [
        isA<CoverLetterError>().having(
          (s) => s.message,
          'message',
          'Cover letter id is required',
        ),
      ],
      verify: (_) {
        verifyNever(() => repository.getCoverLetter(any()));
      },
    );

    blocTest<CoverLetterBloc, CoverLetterState>(
      'LoadCoverLetter maps a repository failure',
      setUp: () {
        when(() => repository.getCoverLetter('cl-1')).thenAnswer(
          (_) async => const Left(Failure.notFoundFailure(message: 'Gone')),
        );
      },
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadCoverLetter('cl-1')),
      expect: () => [
        isA<CoverLetterGenerating>(),
        isA<CoverLetterError>().having((s) => s.message, 'message', 'Gone'),
      ],
    );

    blocTest<CoverLetterBloc, CoverLetterState>(
      'LoadCoverLetters is ignored while generating',
      seed: () => CoverLetterGenerating(),
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadCoverLetters()),
      expect: () => <CoverLetterState>[],
      verify: (_) {
        verifyNever(() => repository.getCoverLetters());
      },
    );

    blocTest<CoverLetterBloc, CoverLetterState>(
      'refreshLetters reloads the saved list',
      setUp: () {
        when(() => repository.getCoverLetters())
            .thenAnswer((_) async => Right([_letter()]));
      },
      build: () => bloc,
      act: (bloc) => bloc.refreshLetters(),
      expect: () => [
        isA<CoverLetterGenerating>(),
        isA<CoverLettersLoaded>()
            .having((s) => s.count, 'count', 1)
            .having((s) => s.isEmpty, 'isEmpty', isFalse),
      ],
    );

    test('loaded state helpers expose readiness and word count', () {
      final loaded = CoverLetterLoaded(
        _letter(text: 'Dear hiring manager, I am excited to apply.'),
      );
      expect(loaded.isReady, isTrue);
      expect(loaded.wordCount, 8);
      expect(bloc.hasLetters, isFalse);
    });
  });

  group('CareerInsightsBloc', () {
    late CareerInsightsBloc bloc;

    setUp(() {
      bloc = CareerInsightsBloc(GetCareerInsightsUseCase(repository));
    });

    tearDown(() => bloc.close());

    blocTest<CareerInsightsBloc, CareerInsightsState>(
      'load maps a repository failure',
      setUp: () {
        when(() => repository.getCareerInsights()).thenAnswer(
          (_) async => const Left(Failure.serverFailure(message: 'AI down')),
        );
      },
      build: () => bloc,
      act: (bloc) => bloc.add(const LoadCareerInsights()),
      expect: () => [
        isA<CareerInsightsLoading>(),
        isA<CareerInsightsError>().having((s) => s.message, 'message', 'AI down'),
      ],
    );

    blocTest<CareerInsightsBloc, CareerInsightsState>(
      'refresh reloads insights after an initial load',
      setUp: () {
        when(() => repository.getCareerInsights())
            .thenAnswer((_) async => Right(_insight(74)));
      },
      build: () => bloc,
      act: (bloc) => bloc.refresh(),
      expect: () => [
        isA<CareerInsightsLoading>(),
        isA<CareerInsightsLoaded>()
            .having((s) => s.overallHealth, 'health', 74),
      ],
    );
  });
}
