import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';

@LazySingleton(as: AiRepository)
class AiRepositoryImpl implements AiRepository {
  final AiRemoteDataSource _remoteDataSource;

  AiRepositoryImpl(this._remoteDataSource);

  /// AI requests are billed per call, so accidentally pasted snippets are
  /// rejected before reaching the backend.
  static const int _minDescriptionLength = 30;
  static const int _maxDescriptionLength = 50000;

  // Resume Analysis

  @override
  Future<Either<Failure, ResumeAnalysis>> analyzeResume(String resumeId) async {
    final id = resumeId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.analyzeResume(id);
      return wrapEnvelopeObject(
        response,
        ResumeAnalysis.fromJson,
        fallbackMessage: 'Failed to analyze resume',
      );
    });
  }

  @override
  Future<Either<Failure, ResumeAnalysis>> getResumeAnalysis(
    String resumeId,
  ) async {
    final id = resumeId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getResumeAnalysis(id);
      return wrapEnvelopeObject(
        response,
        ResumeAnalysis.fromJson,
        fallbackMessage: 'Failed to get resume analysis',
      );
    });
  }

  @override
  Future<Either<Failure, List<ResumeAnalysis>>> getResumeAnalyses() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getResumeAnalyses();
      return wrapEnvelopeList(
        response,
        ResumeAnalysis.fromJson,
        fallbackMessage: 'Failed to load resume analyses',
      );
    });
  }

  // Job Analysis

  @override
  Future<Either<Failure, JobAnalysis>> analyzeJobDescription(
    String jobDescription, {
    String? jobId,
  }) async {
    final description = jobDescription.trim();
    if (description.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job description cannot be empty'),
      );
    }
    if (description.length < _minDescriptionLength) {
      return const Left(
        Failure.validationFailure(
          message: 'Job description looks too short. Please paste the full '
              'description before analyzing.',
        ),
      );
    }
    if (description.length > _maxDescriptionLength) {
      return const Left(
        Failure.validationFailure(
          message: 'Job description is too long. Trim it below 50,000 '
              'characters before analyzing.',
        ),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.analyzeJobDescription(
        description,
        jobId: cleanOptionalString(jobId),
      );
      return wrapEnvelopeObject(
        response,
        JobAnalysis.fromJson,
        fallbackMessage: 'Failed to analyze job description',
      );
    });
  }

  @override
  Future<Either<Failure, JobAnalysis>> getJobAnalysis(String analysisId) async {
    final id = analysisId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Analysis id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getJobAnalysis(id);
      return wrapEnvelopeObject(
        response,
        JobAnalysis.fromJson,
        fallbackMessage: 'Failed to get job analysis',
      );
    });
  }

  @override
  Future<Either<Failure, List<JobAnalysis>>> getJobAnalyses() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getJobAnalyses();
      return wrapEnvelopeList(
        response,
        JobAnalysis.fromJson,
        fallbackMessage: 'Failed to load job analyses',
      );
    });
  }

  // Resume Matching

  @override
  Future<Either<Failure, Map<String, dynamic>>> matchResumeAndJob(
    String resumeId,
    String jobDescription,
  ) async {
    final id = resumeId.trim();
    final description = jobDescription.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    if (description.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job description cannot be empty'),
      );
    }
    if (description.length < _minDescriptionLength) {
      return const Left(
        Failure.validationFailure(
          message: 'Job description looks too short. Please paste the full '
              'description before matching.',
        ),
      );
    }
    if (description.length > _maxDescriptionLength) {
      return const Left(
        Failure.validationFailure(
          message: 'Job description is too long. Trim it below 50,000 '
              'characters before matching.',
        ),
      );
    }
    return guardRepositoryCall(() async {
      final response =
          await _remoteDataSource.matchResumeAndJob(id, description);
      return wrapEnvelopeMap(
        response,
        fallbackMessage: 'Failed to match resume and job',
      );
    });
  }

  @override
  Future<Either<Failure, JobAnalysis>> getMatchResult(String matchId) async {
    final id = matchId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Match id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getMatchResult(id);
      return wrapEnvelopeObject(
        response,
        JobAnalysis.fromJson,
        fallbackMessage: 'Failed to get match result',
      );
    });
  }

  // Interview Prep

  @override
  Future<Either<Failure, InterviewSession>> generateInterviewQuestions(
    String jobId,
  ) async {
    final id = jobId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.generateInterviewQuestions(id);
      return wrapEnvelopeObject(
        response,
        InterviewSession.fromJson,
        fallbackMessage: 'Failed to generate interview questions',
      );
    });
  }

  @override
  Future<Either<Failure, List<InterviewSession>>> getInterviewSessions() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getInterviewSessions();
      return wrapEnvelopeList(
        response,
        InterviewSession.fromJson,
        fallbackMessage: 'Failed to load interview sessions',
      );
    });
  }

  @override
  Future<Either<Failure, InterviewSession>> getInterviewSession(
    String sessionId,
  ) async {
    final id = sessionId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Session id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getInterviewSession(id);
      return wrapEnvelopeObject(
        response,
        InterviewSession.fromJson,
        fallbackMessage: 'Failed to get interview session',
      );
    });
  }

  @override
  Future<Either<Failure, Map<String, dynamic>>> submitAnswer(
    String questionId,
    String answer,
  ) async {
    final id = questionId.trim();
    final trimmedAnswer = answer.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Question id cannot be empty'),
      );
    }
    if (trimmedAnswer.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Answer cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response =
          await _remoteDataSource.submitAnswer(id, trimmedAnswer);
      return wrapEnvelopeMap(
        response,
        fallbackMessage: 'Failed to submit answer',
      );
    });
  }

  @override
  Future<Either<Failure, InterviewResult>> completeInterview(
    String sessionId,
  ) async {
    final id = sessionId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Session id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.completeInterview(id);
      return wrapEnvelopeObject(
        response,
        InterviewResult.fromJson,
        fallbackMessage: 'Failed to complete interview',
      );
    });
  }

  @override
  Future<Either<Failure, InterviewResult>> getInterviewResult(
    String sessionId,
  ) async {
    final id = sessionId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Session id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getInterviewResult(id);
      return wrapEnvelopeObject(
        response,
        InterviewResult.fromJson,
        fallbackMessage: 'Failed to get interview result',
      );
    });
  }

  // Career Insights

  @override
  Future<Either<Failure, CareerInsight>> getCareerInsights() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getCareerInsights();
      return wrapEnvelopeObject(
        response,
        CareerInsight.fromJson,
        fallbackMessage: 'Failed to get career insights',
      );
    });
  }

  @override
  Future<Either<Failure, List<CareerInsight>>> getCareerInsightsHistory() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getCareerInsightsHistory();
      return wrapEnvelopeList(
        response,
        CareerInsight.fromJson,
        fallbackMessage: 'Failed to load career insights history',
      );
    });
  }

  // Cover Letter

  @override
  Future<Either<Failure, CoverLetter>> generateCoverLetter(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) async {
    final id = resumeId.trim();
    final description = jobDescription.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    if (description.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job description cannot be empty'),
      );
    }
    if (description.length < _minDescriptionLength) {
      return const Left(
        Failure.validationFailure(
          message: 'Job description looks too short. Please paste the full '
              'description before generating a cover letter.',
        ),
      );
    }
    if (description.length > _maxDescriptionLength) {
      return const Left(
        Failure.validationFailure(
          message: 'Job description is too long. Trim it below 50,000 '
              'characters before generating a cover letter.',
        ),
      );
    }
    final cleanTone = cleanOptionalString(tone);
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.generateCoverLetter(
        id,
        description,
        jobId: cleanOptionalString(jobId),
        tone: cleanTone,
      );
      return wrapEnvelopeObject(
        response,
        CoverLetter.fromJson,
        fallbackMessage: 'Failed to generate cover letter',
      );
    });
  }

  @override
  Future<Either<Failure, CoverLetter>> getCoverLetter(String id) async {
    final coverLetterId = id.trim();
    if (coverLetterId.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Cover letter id cannot be empty'),
      );
    }
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getCoverLetter(coverLetterId);
      return wrapEnvelopeObject(
        response,
        CoverLetter.fromJson,
        fallbackMessage: 'Failed to get cover letter',
      );
    });
  }

  @override
  Future<Either<Failure, List<CoverLetter>>> getCoverLetters() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getCoverLetters();
      return wrapEnvelopeList(
        response,
        CoverLetter.fromJson,
        fallbackMessage: 'Failed to load cover letters',
      );
    });
  }
}
