import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';
import 'package:jobpilot_ai/domain/usecases/resume/get_resumes_usecase.dart';

class _StubRepository implements ResumeRepository {
  final List<Resume> resumes;
  _StubRepository(this.resumes);

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async => Right(resumes);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Resume _resume(String id, {bool primary = false, DateTime? createdAt}) => Resume(
      id: id,
      userId: 'u1',
      fileName: '$id.pdf',
      filePath: '/tmp/$id.pdf',
      isPrimary: primary,
      createdAt: createdAt,
    );

void main() {
  test('primary resumes come first, then newest, then undated last', () async {
    final useCase = GetResumesUseCase(
      _StubRepository([
        _resume('undated'),
        _resume('old', createdAt: DateTime.utc(2026, 1, 1)),
        _resume('primary', primary: true, createdAt: DateTime.utc(2025, 1, 1)),
        _resume('new', createdAt: DateTime.utc(2026, 2, 1)),
      ]),
    );
    final result = await useCase();
    final ids = result.getOrElse(() => []).map((r) => r.id).toList();
    expect(ids, ['primary', 'new', 'old', 'undated']);
  });
}
