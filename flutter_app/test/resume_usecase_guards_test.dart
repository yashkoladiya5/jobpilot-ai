import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';
import 'package:jobpilot_ai/domain/usecases/resume/delete_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/set_primary_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/upload_resume_usecase.dart';

class _FakeResumeRepository implements ResumeRepository {
  int deleteCalls = 0;
  int primaryCalls = 0;
  String? lastDeleteId;
  String? lastPrimaryId;

  @override
  Future<Either<Failure, void>> deleteResume(String id) async {
    deleteCalls++;
    lastDeleteId = id;
    return const Right(null);
  }

  @override
  Future<Either<Failure, Resume>> setPrimaryResume(String id) async {
    primaryCalls++;
    lastPrimaryId = id;
    return Right(
      Resume(
        id: id,
        userId: 'u1',
        fileName: 'resume.pdf',
        filePath: '/tmp/resume.pdf',
      ),
    );
  }

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async => const Right([]);

  @override
  Future<Either<Failure, Resume>> uploadResume(String filePath) async =>
      const Left(Failure.serverFailure(message: 'not used'));
}

void main() {
  late _FakeResumeRepository repository;

  setUp(() => repository = _FakeResumeRepository());

  test('delete rejects blank ids without calling the repository', () async {
    final result = await DeleteResumeUseCase(repository).call('   ');
    expect(result.isLeft(), isTrue);
    expect(repository.deleteCalls, 0);
  });

  test('delete trims valid ids before delegating', () async {
    await DeleteResumeUseCase(repository).call('  r1  ');
    expect(repository.lastDeleteId, 'r1');
  });

  test('setPrimary rejects blank ids without calling the repository', () async {
    final result = await SetPrimaryResumeUseCase(repository).call('');
    expect(result.isLeft(), isTrue);
    expect(repository.primaryCalls, 0);
  });

  test('upload rejects control characters in the path', () async {
    final result = await UploadResumeUseCase(repository).call('/tmp/a\u0000.pdf');
    expect(result.isLeft(), isTrue);
  });
}
