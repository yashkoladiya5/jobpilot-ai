import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/complete_interview_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_result_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_session_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_resume_analysis_usecase.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

/// These AI use cases each guard their own id before delegating to the
/// repository. The repository-level guards are covered elsewhere; this file
/// covers the domain-layer guards and the trim-before-forward behaviour,
/// which were previously only exercised indirectly through bloc tests.
void main() {
  late _MockAiRepository repository;

  setUp(() {
    repository = _MockAiRepository();
  });

  test('CompleteInterviewUseCase rejects a blank session id', () async {
    final result = await CompleteInterviewUseCase(repository).call('   ');
    expect(
      result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
      'LEFT:Session id is required',
    );
    verifyNever(() => repository.completeInterview(any()));
  });

  test('CompleteInterviewUseCase trims and forwards a valid session id',
      () async {
    when(() => repository.completeInterview('sess-1')).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'stub')),
    );
    final result = await CompleteInterviewUseCase(repository).call(
      '  sess-1  ',
    );
    expect(result.isLeft(), isTrue);
    verify(() => repository.completeInterview('sess-1')).called(1);
  });

  test('GetCoverLetterUseCase rejects a blank id', () async {
    final result = await GetCoverLetterUseCase(repository).call('  ');
    expect(
      result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
      'LEFT:Cover letter id is required',
    );
    verifyNever(() => repository.getCoverLetter(any()));
  });

  test('GetCoverLetterUseCase trims and forwards a valid id', () async {
    when(() => repository.getCoverLetter('cl-1')).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'stub')),
    );
    final result = await GetCoverLetterUseCase(repository).call('  cl-1 ');
    expect(result.isLeft(), isTrue);
    verify(() => repository.getCoverLetter('cl-1')).called(1);
  });

  test('GetInterviewSessionUseCase rejects a blank session id', () async {
    final result = await GetInterviewSessionUseCase(repository).call('');
    expect(
      result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
      'LEFT:Session id is required',
    );
    verifyNever(() => repository.getInterviewSession(any()));
  });

  test('GetInterviewSessionUseCase trims and forwards a valid session id',
      () async {
    when(() => repository.getInterviewSession('sess-1')).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'stub')),
    );
    final result = await GetInterviewSessionUseCase(repository).call(
      ' sess-1 ',
    );
    expect(result.isLeft(), isTrue);
    verify(() => repository.getInterviewSession('sess-1')).called(1);
  });

  test('GetInterviewResultUseCase rejects a blank session id', () async {
    final result = await GetInterviewResultUseCase(repository).call('   ');
    expect(
      result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
      'LEFT:Session id is required',
    );
    verifyNever(() => repository.getInterviewResult(any()));
  });

  test('GetInterviewResultUseCase trims and forwards a valid session id',
      () async {
    when(() => repository.getInterviewResult('sess-1')).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'stub')),
    );
    final result = await GetInterviewResultUseCase(repository).call(
      '  sess-1  ',
    );
    expect(result.isLeft(), isTrue);
    verify(() => repository.getInterviewResult('sess-1')).called(1);
  });

  test('GetResumeAnalysisUseCase rejects a blank resume id', () async {
    final result = await GetResumeAnalysisUseCase(repository).call('  ');
    expect(
      result.fold((f) => 'LEFT:${f.userMessage}', (_) => 'RIGHT'),
      'LEFT:Resume id is required',
    );
    verifyNever(() => repository.getResumeAnalysis(any()));
  });

  test('GetResumeAnalysisUseCase trims and forwards a valid resume id',
      () async {
    when(() => repository.getResumeAnalysis('res-1')).thenAnswer(
      (_) async => const Left(Failure.serverFailure(message: 'stub')),
    );
    final result = await GetResumeAnalysisUseCase(repository).call(' res-1 ');
    expect(result.isLeft(), isTrue);
    verify(() => repository.getResumeAnalysis('res-1')).called(1);
  });
}
