import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/ai_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';

import 'support/fake_dio_client.dart';

void main() {
  late FakeDioClient client;
  late AiRepositoryImpl repository;

  setUp(() {
    client = FakeDioClient();
    repository = AiRepositoryImpl(AiRemoteDataSource(client));
  });

  test('a failed envelope surfaces the backend message across queries',
      () async {
    client.response = const {
      'success': false,
      'message': 'AI quota exceeded',
      'data': null,
    };

    for (final result in <Future<Either<Failure, dynamic>>>[
      repository.getJobAnalyses(),
      repository.getResumeAnalyses(),
      repository.getCareerInsights(),
      repository.getCareerInsightsHistory(),
      repository.getCoverLetters(),
      repository.getInterviewSessions(),
      repository.getJobAnalysis('ja-1'),
      repository.getMatchResult('m-1'),
      repository.getInterviewSession('s-1'),
      repository.completeInterview('s-1'),
      repository.getInterviewResult('s-1'),
      repository.getCoverLetter('cl-1'),
      repository.submitAnswer('q-1', 'answer'),
    ]) {
      final outcome = await result;
      expect(
        outcome,
        isA<Left<Failure, dynamic>>().having(
          (left) => left.value.userMessage,
          'message',
          'AI quota exceeded',
        ),
      );
    }
  });

  test('malformed payloads become invalid-response server failures', () async {
    client.response = 'not-json-object';

    final listResult = await repository.getJobAnalyses();
    expect(
      listResult,
      isA<Left<Failure, List<JobAnalysis>>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Invalid server response'),
      ),
    );

    final detailResult = await repository.getCoverLetter('cl-1');
    expect(
      detailResult,
      isA<Left<Failure, dynamic>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Invalid server response'),
      ),
    );
  });

  test('missing data on an object endpoint returns the fallback failure',
      () async {
    client.response = const {
      'success': true,
      'message': '',
      'data': null,
    };

    final result = await repository.getJobAnalysis('ja-1');

    expect(
      result,
      isA<Left<Failure, JobAnalysis>>().having(
        (left) => left.value.userMessage,
        'message',
        'Failed to get job analysis',
      ),
    );
  });
}
