import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/ai_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';

import 'support/fake_dio_client.dart';

void main() {
  late FakeDioClient client;
  late AiRepositoryImpl repository;

  setUp(() {
    client = FakeDioClient(const {
      'success': true,
      'message': 'ok',
      'data': {'id': 'cl-1'},
    });
    repository = AiRepositoryImpl(AiRemoteDataSource(client));
  });

  test('accepts a description exactly at the 50,000 character limit', () async {
    final description = 'x' * 50000;

    final result = await repository.generateCoverLetter('res-1', description);

    expect(result, isA<Right<Failure, CoverLetter>>());
    final payload = client.requests.single.data as Map<String, dynamic>;
    expect((payload['jobDescription'] as String).length, 50000);
  });

  test('rejects a description over 50,000 characters before posting',
      () async {
    final result = await repository.generateCoverLetter(
      'res-1',
      'x' * 50001,
    );

    expect(
      result,
      isA<Left<Failure, CoverLetter>>().having(
        (left) => left.value.userMessage,
        'message',
        allOf(contains('too long'), contains('before generating a cover letter')),
      ),
    );
    expect(client.requests, isEmpty);
  });

  test('trims optional tone and job id and omits them when blank', () async {
    await repository.generateCoverLetter(
      ' res-1 ',
      '  ${'x' * 40}  ',
      jobId: '  job-7  ',
      tone: '  friendly  ',
    );

    final payload = client.requests.single.data as Map<String, dynamic>;
    expect(payload['resumeId'], 'res-1');
    expect(payload['jobId'], 'job-7');
    expect(payload['tone'], 'friendly');

    client.requests.clear();
    await repository.generateCoverLetter(
      'res-1',
      'x' * 40,
      jobId: '   ',
      tone: '   ',
    );
    final blankPayload = client.requests.single.data as Map<String, dynamic>;
    expect(blankPayload.containsKey('jobId'), isFalse);
    expect(blankPayload.containsKey('tone'), isFalse);
  });
}
