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

  test('analyzeResume trims the id and posts to the resume analyze endpoint',
      () async {
    await dataSource.analyzeResume('  res-1  ');

    final request = client.requests.single;
    expect(request.method, 'POST');
    expect(request.path, ApiConstants.resumeAnalyze('res-1'));
  });

  test('analyzeJobDescription trims the description and omits blank job ids',
      () async {
    await dataSource.analyzeJobDescription('  Senior Flutter role  ');

    final payload = client.requests.single.data as Map<String, dynamic>;
    expect(payload['jobDescription'], 'Senior Flutter role');
    expect(payload.containsKey('jobId'), isFalse);

    client.requests.clear();
    await dataSource.analyzeJobDescription('desc', jobId: '   ');
    final blankPayload = client.requests.single.data as Map<String, dynamic>;
    expect(blankPayload.containsKey('jobId'), isFalse);
  });

  test('analyzeJobDescription keeps a trimmed job id when provided', () async {
    await dataSource.analyzeJobDescription('desc', jobId: '  job-9  ');

    final payload = client.requests.single.data as Map<String, dynamic>;
    expect(payload['jobId'], 'job-9');
  });

  test('matchResumeAndJob trims both inputs', () async {
    await dataSource.matchResumeAndJob('  res-1 ', '  the job text ');

    final request = client.requests.single;
    expect(request.path, ApiConstants.match);
    expect(request.data, {
      'resumeId': 'res-1',
      'jobDescription': 'the job text',
    });
  });

  test('generateInterviewQuestions refuses a blank job id without a request',
      () {
    expect(
      () => dataSource.generateInterviewQuestions('   '),
      throwsA(isA<FormatException>()),
    );
    expect(client.requests, isEmpty);
  });

  test('generateInterviewQuestions trims the job id for the URL', () async {
    await dataSource.generateInterviewQuestions('  job-1 ');

    expect(client.requests.single.path, ApiConstants.interviewGenerate('job-1'));
  });

  test('submitAnswer trims the question id and answer', () async {
    await dataSource.submitAnswer('  q-1  ', '  my answer  ');

    final request = client.requests.single;
    expect(request.path, ApiConstants.interviewAnswer);
    expect(request.data, {'questionId': 'q-1', 'answer': 'my answer'});
  });

  test('generateCoverLetter rejects blank required inputs before posting', () {
    expect(
      () => dataSource.generateCoverLetter('', 'job description'),
      throwsA(isA<FormatException>()),
    );
    expect(
      () => dataSource.generateCoverLetter('res-1', '   '),
      throwsA(isA<FormatException>()),
    );
    expect(client.requests, isEmpty);
  });

  test('generateCoverLetter trims inputs and drops optional blanks', () async {
    await dataSource.generateCoverLetter(
      '  res-1 ',
      '  build things ',
      tone: '  confident ',
    );

    final payload = client.requests.single.data as Map<String, dynamic>;
    expect(payload, {
      'resumeId': 'res-1',
      'jobDescription': 'build things',
      'tone': 'confident',
    });

    client.requests.clear();
    await dataSource.generateCoverLetter('res-1', 'jd', jobId: '  ');
    final withoutJob = client.requests.single.data as Map<String, dynamic>;
    expect(withoutJob.containsKey('jobId'), isFalse);
  });

  test('a malformed payload reports the endpoint that produced it', () async {
    client.response = 'not-a-map';

    await expectLater(
      dataSource.getCareerInsights(),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains(ApiConstants.careerInsights),
        ),
      ),
    );
  });
}
