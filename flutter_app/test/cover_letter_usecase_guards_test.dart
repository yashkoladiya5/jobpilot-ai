import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_cover_letter_usecase.dart';
import 'package:mocktail/mocktail.dart';

class _MockAiRepository extends Mock implements AiRepository {}

CoverLetter _letter() => CoverLetter(
      id: 'c1',
      resumeId: 'r1',
      resumeFileName: 'resume.pdf',
      jobId: 'j1',
      jobDescription: 'Senior Flutter role description',
      tone: 'formal',
      coverLetterText: 'Dear hiring manager,',
      status: 'COMPLETED',
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  late _MockAiRepository repository;
  late GenerateCoverLetterUseCase useCase;

  setUp(() {
    repository = _MockAiRepository();
    useCase = GenerateCoverLetterUseCase(repository);
  });

  test('rejects blank ids and descriptions without calling the repository', () async {
    expect(await useCase('   ', 'A role'), isA<Left<Failure, CoverLetter>>());
    expect(await useCase('r1', '   '), isA<Left<Failure, CoverLetter>>());
    expect(
      await useCase('r1', 'x' * 20001),
      isA<Left<Failure, CoverLetter>>(),
    );
    verifyNever(
      () => repository.generateCoverLetter(
        any(),
        any(),
        jobId: any(named: 'jobId'),
        tone: any(named: 'tone'),
      ),
    );
  });

  test('trims inputs and drops blank optional values', () async {
    when(
      () => repository.generateCoverLetter(
        'r1',
        'Senior Flutter role description',
        jobId: null,
        tone: null,
      ),
    ).thenAnswer((_) async => Right(_letter()));

    final result = await useCase(
      '  r1  ',
      '  Senior Flutter role description  ',
      jobId: '   ',
      tone: '   ',
    );

    expect(result.isRight(), isTrue);
  });
}
