import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/job_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/job_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockJobRemoteDataSource extends Mock implements JobRemoteDataSource {}

void main() {
  late _MockJobRemoteDataSource remote;
  late JobRepositoryImpl repository;

  setUp(() {
    remote = _MockJobRemoteDataSource();
    repository = JobRepositoryImpl(remote);
  });

  test('rejects job URLs containing credentials before calling the API', () async {
    final result = await repository.createJob(
      const CreateJobParams(
        companyName: 'Acme',
        role: 'Engineer',
        jobUrl: 'https://user:pass@example.com/job',
      ),
    );

    expect(result, isA<Left<Failure, JobApplication>>());
    result.fold(
      (failure) => expect(failure.message, contains('credentials')),
      (_) => fail('Expected validation failure'),
    );
    verifyNever(() => remote.createJob(any()));
  });

  test('forwards a valid job URL after trimming', () async {
    when(() => remote.createJob(any())).thenAnswer(
      (_) async => {
        'success': true,
        'message': 'Created',
        'data': {
          'id': 'job-1',
          'companyName': 'Acme',
          'role': 'Engineer',
          'status': 'APPLIED',
          'appliedDate': '2026-01-01T00:00:00.000Z',
          'jobUrl': 'https://example.com/job',
        },
      },
    );

    final result = await repository.createJob(
      const CreateJobParams(
        companyName: ' Acme ',
        role: ' Engineer ',
        jobUrl: ' https://example.com/job ',
      ),
    );

    expect(result.isRight(), isTrue);
    final captured = verify(() => remote.createJob(captureAny())).captured.single
        as Map<String, dynamic>;
    expect(captured['jobUrl'], 'https://example.com/job');
    expect(captured['companyName'], 'Acme');
  });
}
