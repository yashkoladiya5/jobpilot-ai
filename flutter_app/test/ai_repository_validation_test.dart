import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/ai_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';

import 'support/fake_dio_client.dart';

void main() {
  late FakeDioClient client;
  late AiRepositoryImpl repository;

  final longDescription = 'x' * 40;
  final tooLongDescription = 'x' * 50001;

  setUp(() {
    client = FakeDioClient();
    repository = AiRepositoryImpl(AiRemoteDataSource(client));
  });

  Matcher validationFailureWith(String message) =>
      isA<Left<Failure, dynamic>>().having(
        (left) => (left.value).userMessage,
        'message',
        message,
      );

  test('analyzeResume rejects a blank id without calling the network',
      () async {
    final result = await repository.analyzeResume('   ');

    expect(result, validationFailureWith('Resume id cannot be empty'));
    expect(client.requests, isEmpty);
  });

  test('analyzeResume maps a successful envelope to a parsed entity', () async {
    final result = await repository.analyzeResume(' res-1 ');

    expect(result, isA<Right<Failure, ResumeAnalysis>>());
    expect(client.requests.single.path, contains('res-1'));
  });

  test('analyzeJobDescription enforces empty, short, and long guards',
      () async {
    expect(
      await repository.analyzeJobDescription('   '),
      validationFailureWith('Job description cannot be empty'),
    );
    expect(
      await repository.analyzeJobDescription('too short'),
      isA<Left<Failure, dynamic>>().having(
        (left) => (left.value).userMessage,
        'message',
        contains('looks too short'),
      ),
    );
    expect(
      await repository.analyzeJobDescription(tooLongDescription),
      isA<Left<Failure, dynamic>>().having(
        (left) => (left.value).userMessage,
        'message',
        contains('too long'),
      ),
    );
    expect(client.requests, isEmpty);
  });

  test('analyzeJobDescription drops a blank job id and posts trimmed text',
      () async {
    await repository.analyzeJobDescription(
      '  $longDescription  ',
      jobId: '   ',
    );

    final payload = client.requests.single.data as Map<String, dynamic>;
    expect(payload['jobDescription'], longDescription);
    expect(payload.containsKey('jobId'), isFalse);
  });

  test('lookup methods reject blank ids before calling the network', () async {
    expect(
      await repository.getResumeAnalysis(''),
      validationFailureWith('Resume id cannot be empty'),
    );
    expect(
      await repository.getJobAnalysis('  '),
      validationFailureWith('Analysis id cannot be empty'),
    );
    expect(
      await repository.getMatchResult(''),
      validationFailureWith('Match id cannot be empty'),
    );
    expect(
      await repository.generateInterviewQuestions('  '),
      validationFailureWith('Job id cannot be empty'),
    );
    expect(
      await repository.getInterviewSession(''),
      validationFailureWith('Session id cannot be empty'),
    );
    expect(
      await repository.completeInterview(' '),
      validationFailureWith('Session id cannot be empty'),
    );
    expect(
      await repository.getInterviewResult(''),
      validationFailureWith('Session id cannot be empty'),
    );
    expect(
      await repository.getCoverLetter('  '),
      validationFailureWith('Cover letter id cannot be empty'),
    );
    expect(client.requests, isEmpty);
  });

  test('matchResumeAndJob guards id, blank, short, and long descriptions',
      () async {
    expect(
      await repository.matchResumeAndJob('', longDescription),
      validationFailureWith('Resume id cannot be empty'),
    );
    expect(
      await repository.matchResumeAndJob('res-1', ' '),
      validationFailureWith('Job description cannot be empty'),
    );
    expect(
      await repository.matchResumeAndJob('res-1', 'short'),
      isA<Left<Failure, dynamic>>().having(
        (left) => (left.value).userMessage,
        'message',
        contains('before matching'),
      ),
    );
    expect(
      await repository.matchResumeAndJob('res-1', tooLongDescription),
      isA<Left<Failure, dynamic>>().having(
        (left) => (left.value).userMessage,
        'message',
        contains('before matching'),
      ),
    );
    expect(client.requests, isEmpty);
  });

  test('submitAnswer requires both a question id and an answer', () async {
    expect(
      await repository.submitAnswer('', 'answer'),
      validationFailureWith('Question id cannot be empty'),
    );
    expect(
      await repository.submitAnswer('q-1', '   '),
      validationFailureWith('Answer cannot be empty'),
    );
    expect(client.requests, isEmpty);
  });

  test('generateCoverLetter guards id and description before posting',
      () async {
    expect(
      await repository.generateCoverLetter('', 'job description text here'),
      validationFailureWith('Resume id cannot be empty'),
    );
    expect(
      await repository.generateCoverLetter('res-1', '  '),
      validationFailureWith('Job description cannot be empty'),
    );
    expect(
      await repository.generateCoverLetter('res-1', 'too short'),
      isA<Left<Failure, dynamic>>().having(
        (left) => (left.value).userMessage,
        'message',
        contains('before generating a cover letter'),
      ),
    );
    expect(client.requests, isEmpty);

    // A valid request goes through and drops blank optional fields.
    client.response = const {
      'success': true,
      'message': 'ok',
      'data': {'id': 'cl-1'},
    };
    final result = await repository.generateCoverLetter(
      ' res-1 ',
      longDescription,
      tone: '  ',
      jobId: 'job-1',
    );
    expect(result.isRight(), isTrue);
    final payload = client.requests.single.data as Map<String, dynamic>;
    expect(payload['resumeId'], 'res-1');
    expect(payload['jobId'], 'job-1');
    expect(payload.containsKey('tone'), isFalse);
  });
}
