import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letters_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_sessions_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_jobs_usecase.dart';

class _FakeJobRepository implements JobRepository {
  final List<JobApplication> jobs;
  _FakeJobRepository(this.jobs);

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs() async => Right(jobs);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeAiRepository implements AiRepository {
  final List<CoverLetter> letters;
  final List<InterviewSession> sessions;
  _FakeAiRepository({this.letters = const [], this.sessions = const []});

  @override
  Future<Either<Failure, List<CoverLetter>>> getCoverLetters() async =>
      Right(letters);

  @override
  Future<Either<Failure, List<InterviewSession>>> getInterviewSessions() async =>
      Right(sessions);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

JobApplication _job(String id, DateTime applied) => JobApplication(
      id: id,
      companyName: 'Acme',
      role: 'Dev',
      status: ApplicationStatus.applied,
      appliedDate: applied,
    );

CoverLetter _letter(String id, DateTime created) => CoverLetter(
      id: id,
      resumeId: 'r1',
      resumeFileName: 'cv.pdf',
      jobDescription: 'desc',
      tone: 'professional',
      coverLetterText: 'body',
      status: 'COMPLETED',
      createdAt: created,
    );

InterviewSession _session(String id, DateTime created) => InterviewSession(
      id: id,
      companyName: 'Acme',
      role: 'Dev',
      status: 'completed',
      totalQuestions: 0,
      answeredQuestions: 0,
      questions: const [],
      createdAt: created,
    );

void main() {
  test('jobs are returned newest applied first', () async {
    final useCase = GetJobsUseCase(
      _FakeJobRepository([
        _job('old', DateTime.utc(2026, 1, 1)),
        _job('new', DateTime.utc(2026, 2, 1)),
      ]),
    );
    final result = await useCase();
    expect(result.getOrElse(() => []).map((j) => j.id), ['new', 'old']);
  });

  test('cover letters are returned newest first', () async {
    final useCase = GetCoverLettersUseCase(
      _FakeAiRepository(letters: [
        _letter('old', DateTime.utc(2026, 1, 1)),
        _letter('new', DateTime.utc(2026, 3, 1)),
      ]),
    );
    final result = await useCase();
    expect(result.getOrElse(() => []).map((l) => l.id), ['new', 'old']);
  });

  test('interview sessions are returned newest first', () async {
    final useCase = GetInterviewSessionsUseCase(
      _FakeAiRepository(sessions: [
        _session('old', DateTime.utc(2026, 1, 1)),
        _session('new', DateTime.utc(2026, 4, 1)),
      ]),
    );
    final result = await useCase();
    expect(result.getOrElse(() => []).map((s) => s.id), ['new', 'old']);
  });
}
