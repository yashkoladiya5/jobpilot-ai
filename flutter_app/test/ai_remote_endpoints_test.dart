import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';

import 'support/fake_dio_client.dart';

void main() {
  late FakeDioClient client;
  late AiRemoteDataSource dataSource;

  setUp(() {
    client = FakeDioClient();
    dataSource = AiRemoteDataSource(client);
  });

  test('history lookup endpoints trim ids and use their canonical paths',
      () async {
    await dataSource.getResumeAnalysis('  r-1  ');
    await dataSource.getResumeAnalyses();
    await dataSource.getJobAnalysis('  a-1  ');
    await dataSource.getJobAnalyses();
    await dataSource.getMatchResult('  m-1  ');
    await dataSource.getInterviewSessions();
    await dataSource.getInterviewSession('  s-1  ');
    await dataSource.getInterviewResult('  s-1  ');
    await dataSource.getCareerInsightsHistory();
    await dataSource.getCoverLetter('  c-1  ');
    await dataSource.getCoverLetters();

    expect(
      client.requests.map((request) => request.method).toSet(),
      {'GET'},
    );
    expect(
      client.requests.map((request) => request.path).toList(),
      [
        ApiConstants.resumeAnalysis('r-1'),
        ApiConstants.resumeAnalyses,
        ApiConstants.jobAnalysis('a-1'),
        ApiConstants.jobAnalyses,
        ApiConstants.matchResult('m-1'),
        ApiConstants.interviewSessions,
        ApiConstants.interviewSession('s-1'),
        ApiConstants.interviewResult('s-1'),
        ApiConstants.careerInsightsHistory,
        ApiConstants.coverLetter('c-1'),
        ApiConstants.coverLetterList,
      ],
    );
  });

  test('interview mutation endpoints trim ids and post to canonical paths',
      () async {
    await dataSource.completeInterview('  s-1  ');
    await dataSource.analyzeResume('  r-1  ');

    expect(client.requests[0].method, 'POST');
    expect(client.requests[0].path, ApiConstants.interviewComplete('s-1'));
    expect(client.requests[1].method, 'POST');
    expect(client.requests[1].path, ApiConstants.resumeAnalyze('r-1'));
  });

  test('a malformed list payload reports the list endpoint', () async {
    client.response = ['not', 'a', 'map'];

    await expectLater(
      dataSource.getJobAnalyses(),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains(ApiConstants.jobAnalyses),
        ),
      ),
    );
  });
}
