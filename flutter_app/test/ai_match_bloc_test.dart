import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/match_resume_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

// Long enough to clear the bloc's 30-character minimum.
const longDescription =
    'We are hiring a senior Flutter engineer to join our platform team and '
    'build delightful cross-platform experiences for millions of users.';

final validMatchPayload = <String, dynamic>{
  'matchScore': 85,
  'matchedSkills': <String>['Flutter', 'Dart'],
  'missingSkills': <String>['Kubernetes'],
  'priorityImprovements': <String>['Add platform experience'],
  'interviewRiskAreas': <String>['System design'],
};

void main() {
  late _MockAiRepository repository;
  late AiMatchBloc bloc;

  setUp(() {
    repository = _MockAiRepository();
    bloc = AiMatchBloc(MatchResumeJobUseCase(repository));
  });

  tearDown(() {
    bloc.close();
  });

  test('initial state is AiMatchInitial', () {
    expect(bloc.state, isA<AiMatchInitial>());
  });

  blocTest<AiMatchBloc, AiMatchState>(
    'MatchResumeToJob rejects a blank resume id',
    build: () => bloc,
    act: (bloc) => bloc.add(const MatchResumeToJob('  ', longDescription)),
    expect: () => [
      isA<AiMatchError>()
          .having((s) => s.message, 'message', 'Select a resume before matching'),
    ],
    verify: (_) {
      verifyNever(() => repository.matchResumeAndJob(any(), any()));
    },
  );

  blocTest<AiMatchBloc, AiMatchState>(
    'MatchResumeToJob rejects a description shorter than the minimum',
    build: () => bloc,
    act: (bloc) => bloc.add(const MatchResumeToJob('res-1', 'too short')),
    expect: () => [
      isA<AiMatchError>().having(
        (s) => s.message,
        'message',
        'Job description looks too short. Paste the full description first.',
      ),
    ],
    verify: (_) {
      verifyNever(() => repository.matchResumeAndJob(any(), any()));
    },
  );

  blocTest<AiMatchBloc, AiMatchState>(
    'MatchResumeToJob parses a valid payload into a loaded result',
    setUp: () {
      when(() => repository.matchResumeAndJob(any(), any()))
          .thenAnswer((_) async => Right(validMatchPayload));
    },
    build: () => bloc,
    act: (bloc) =>
        bloc.add(const MatchResumeToJob('res-1', longDescription)),
    expect: () => [
      isA<AiMatchMatching>(),
      isA<AiMatchLoaded>()
          .having((s) => s.result.matchScore, 'matchScore', 85)
          .having((s) => s.result.missingSkills, 'missingSkills',
              ['Kubernetes']),
    ],
  );

  blocTest<AiMatchBloc, AiMatchState>(
    'MatchResumeToJob surfaces a parse failure as an error state',
    setUp: () {
      // A non-numeric matchScore makes MatchResult.fromJson throw, which the
      // bloc must convert into a friendly error instead of crashing.
      when(() => repository.matchResumeAndJob(any(), any())).thenAnswer(
        (_) async => Right(<String, dynamic>{'matchScore': 'not-a-number'}),
      );
    },
    build: () => bloc,
    act: (bloc) =>
        bloc.add(const MatchResumeToJob('res-1', longDescription)),
    expect: () => [
      isA<AiMatchMatching>(),
      isA<AiMatchError>().having(
        (s) => s.message,
        'message',
        'Could not parse the match result. Please try again.',
      ),
    ],
  );

  blocTest<AiMatchBloc, AiMatchState>(
    'LoadMatches clears the screen back to the entry state',
    seed: () => AiMatchLoaded(
      MatchResult(
        matchScore: 85,
        matchedSkills: const ['Flutter'],
        missingSkills: const [],
        priorityImprovements: const [],
        interviewRiskAreas: const [],
      ),
    ),
    build: () => bloc,
    act: (bloc) => bloc.add(const LoadMatches()),
    expect: () => [
      isA<AiMatchInitial>(),
    ],
  );
}