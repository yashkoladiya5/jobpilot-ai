import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/ai_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';

import 'support/fake_dio_client.dart';

Map<String, dynamic> okEnvelope(Object? data) => {
      'success': true,
      'message': 'ok',
      'data': data,
    };

void main() {
  late FakeDioClient client;
  late AiRepositoryImpl repository;

  setUp(() {
    client = FakeDioClient();
    repository = AiRepositoryImpl(AiRemoteDataSource(client));
  });

  test('list queries parse each history endpoint', () async {
    client.response = okEnvelope([
      {
        'id': 'ra-1',
        'resumeId': 'r-1',
        'resumeFileName': 'cv.pdf',
        'atsScore': 81,
        'createdAt': '2026-01-02T00:00:00Z',
      },
    ]);
    final analyses = await repository.getResumeAnalyses();
    expect(analyses.getOrElse(() => throw StateError('left')), hasLength(1));

    client.response = okEnvelope([
      {'id': 'ja-1', 'resumeMatchScore': 72},
    ]);
    final jobAnalyses = await repository.getJobAnalyses();
    expect(jobAnalyses.getOrElse(() => throw StateError('left')), hasLength(1));

    client.response = okEnvelope([
      {'id': 's-1', 'companyName': 'Acme', 'role': 'Dev'},
    ]);
    final sessions = await repository.getInterviewSessions();
    expect(sessions.getOrElse(() => throw StateError('left')), hasLength(1));

    client.response = okEnvelope([
      {'careerScore': 66, 'skillGaps': ['Kubernetes']},
    ]);
    final history = await repository.getCareerInsightsHistory();
    expect(history.getOrElse(() => throw StateError('left')), hasLength(1));

    client.response = okEnvelope([
      {'id': 'cl-1', 'coverLetterText': 'Hello'},
    ]);
    final letters = await repository.getCoverLetters();
    expect(letters.getOrElse(() => throw StateError('left')), hasLength(1));
  });

  test('detail queries parse single objects', () async {
    client.response = okEnvelope({'id': 'ja-1', 'resumeMatchScore': 65});
    final jobAnalysis = await repository.getJobAnalysis(' ja-1 ');
    expect(
      jobAnalysis.getOrElse(() => throw StateError('left')),
      isA<JobAnalysis>().having((a) => a.id, 'id', 'ja-1'),
    );
    expect(client.requests.last.path, contains('ja-1'));

    client.response = okEnvelope({'id': 'm-1', 'resumeMatchScore': 70});
    final match = await repository.getMatchResult('m-1');
    expect(match.isRight(), isTrue);

    client.response = okEnvelope({'id': 's-1', 'status': 'in_progress'});
    final session = await repository.getInterviewSession(' s-1 ');
    expect(
      session.getOrElse(() => throw StateError('left')),
      isA<InterviewSession>().having((s) => s.id, 'id', 's-1'),
    );

    client.response = okEnvelope({
      'overallScore': 84,
      'categoryScores': {'technical': 90},
      'strengths': ['Clarity'],
      'improvements': ['Depth'],
      'summary': 'Strong',
    });
    final completed = await repository.completeInterview(' s-1 ');
    expect(
      completed.getOrElse(() => throw StateError('left')),
      isA<InterviewResult>().having((r) => r.overallScore, 'score', 84),
    );

    client.response = okEnvelope({'overallScore': 77});
    final result = await repository.getInterviewResult('s-1');
    expect(result.isRight(), isTrue);

    client.response = okEnvelope({
      'careerScore': 74,
      'interviewReadiness': 70,
    });
    final insight = await repository.getCareerInsights();
    expect(
      insight.getOrElse(() => throw StateError('left')),
      isA<CareerInsight>().having((i) => i.careerScore, 'score', 74),
    );

    client.response = okEnvelope({'id': 'cl-1', 'coverLetterText': 'Body'});
    final letter = await repository.getCoverLetter(' cl-1 ');
    expect(
      letter.getOrElse(() => throw StateError('left')),
      isA<CoverLetter>().having((c) => c.id, 'id', 'cl-1'),
    );
  });

  test('match, answer submission and resume analysis return parsed payloads',
      () async {
    client.response = okEnvelope({'matchScore': 91, 'matchedSkills': ['Dart']});
    final match = await repository.matchResumeAndJob(
      ' res-1 ',
      'x' * 40,
    );
    expect(
      match.getOrElse(() => throw StateError('left'))['matchScore'],
      91,
    );

    client.response = okEnvelope({'status': 'recorded'});
    final answer = await repository.submitAnswer(' q-1 ', '  my answer  ');
    expect(answer.getOrElse(() => throw StateError('left'))['status'],
        'recorded');
    final answerPayload = client.requests.last.data as Map<String, dynamic>;
    expect(answerPayload, {'questionId': 'q-1', 'answer': 'my answer'});

    client.response = okEnvelope({
      'id': 'ra-1',
      'resumeId': 'res-1',
      'atsScore': 88,
    });
    final analysis = await repository.analyzeResume(' res-1 ');
    expect(
      analysis.getOrElse(() => throw StateError('left')),
      isA<ResumeAnalysis>().having((a) => a.atsScore, 'atsScore', 88),
    );
  });
}
