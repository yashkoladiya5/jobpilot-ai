import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/resume_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:mocktail/mocktail.dart';

class _MockResumeRemoteDataSource extends Mock
    implements ResumeRemoteDataSource {}

void main() {
  late _MockResumeRemoteDataSource remote;
  late ResumeRepositoryImpl repository;

  setUp(() {
    remote = _MockResumeRemoteDataSource();
    repository = ResumeRepositoryImpl(remote);
  });

  test('rejects paths without a real file extension', () async {
    for (final path in ['/tmp/pdf', '/tmp/resume.rtf', '/tmp/resume']) {
      final result = await repository.uploadResume(path);
      expect(result, isA<Left<Failure, Resume>>(), reason: path);
      result.fold(
        (failure) => expect(failure.message, contains('Unsupported resume format')),
        (_) => fail('Expected validation failure'),
      );
    }
    verifyNever(() => remote.uploadResume(any()));
  });

  test('accepts a supported extension and checks file existence', () async {
    final result = await repository.uploadResume('/tmp/definitely-missing-resume.pdf');
    expect(result, isA<Left<Failure, Resume>>());
    result.fold(
      (failure) => expect(failure.message, contains('not found')),
      (_) => fail('Expected missing-file failure'),
    );
  });
}
