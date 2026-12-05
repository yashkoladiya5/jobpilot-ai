import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/ai_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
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

  // Resume Analysis

  @override
  Future<Either<Failure, ResumeAnalysis>> analyzeResume(String resumeId) async {
    final id = resumeId.trim();
    if (id.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.analyzeResume(id);
      return _envelopeObject(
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
    return _guard(() async {
      final response = await _remoteDataSource.getResumeAnalysis(id);
      return _envelopeObject(
        response,
        ResumeAnalysis.fromJson,
        fallbackMessage: 'Failed to get resume analysis',
      );
    });
  }

  @override
  Future<Either<Failure, List<ResumeAnalysis>>> getResumeAnalyses() {
    return _guard(() async {
      final response = await _remoteDataSource.getResumeAnalyses();
      return _envelopeList(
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
    return _guard(() async {
      final response = await _remoteDataSource.analyzeJobDescription(
        description,
        jobId: _clean(jobId),
      );
      return _envelopeObject(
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
    return _guard(() async {
      final response = await _remoteDataSource.getJobAnalysis(id);
      return _envelopeObject(
        response,
        JobAnalysis.fromJson,
        fallbackMessage: 'Failed to get job analysis',
      );
    });
  }

  @override
  Future<Either<Failure, List<JobAnalysis>>> getJobAnalyses() {
    return _guard(() async {
      final response = await _remoteDataSource.getJobAnalyses();
      return _envelopeList(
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
    return _guard(() async {
      final response =
          await _remoteDataSource.matchResumeAndJob(id, description);
      return _envelopeMap(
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
    return _guard(() async {
      final response = await _remoteDataSource.getMatchResult(id);
      return _envelopeObject(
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
    return _guard(() async {
      final response = await _remoteDataSource.generateInterviewQuestions(id);
      return _envelopeObject(
        response,
        InterviewSession.fromJson,
        fallbackMessage: 'Failed to generate interview questions',
      );
    });
  }

  @override
  Future<Either<Failure, List<InterviewSession>>> getInterviewSessions() {
    return _guard(() async {
      final response = await _remoteDataSource.getInterviewSessions();
      return _envelopeList(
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
    return _guard(() async {
      final response = await _remoteDataSource.getInterviewSession(id);
      return _envelopeObject(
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
    return _guard(() async {
      final response =
          await _remoteDataSource.submitAnswer(id, trimmedAnswer);
      return _envelopeMap(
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
    return _guard(() async {
      final response = await _remoteDataSource.completeInterview(id);
      return _envelopeObject(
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
    return _guard(() async {
      final response = await _remoteDataSource.getInterviewResult(id);
      return _envelopeObject(
        response,
        InterviewResult.fromJson,
        fallbackMessage: 'Failed to get interview result',
      );
    });
  }

  // Career Insights

  @override
  Future<Either<Failure, CareerInsight>> getCareerInsights() {
    return _guard(() async {
      final response = await _remoteDataSource.getCareerInsights();
      return _envelopeObject(
        response,
        CareerInsight.fromJson,
        fallbackMessage: 'Failed to get career insights',
      );
    });
  }

  @override
  Future<Either<Failure, List<CareerInsight>>> getCareerInsightsHistory() {
    return _guard(() async {
      final response = await _remoteDataSource.getCareerInsightsHistory();
      return _envelopeList(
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
    final cleanTone = _clean(tone);
    return _guard(() async {
      final response = await _remoteDataSource.generateCoverLetter(
        id,
        description,
        jobId: _clean(jobId),
        tone: cleanTone,
      );
      return _envelopeObject(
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
    return _guard(() async {
      final response = await _remoteDataSource.getCoverLetter(coverLetterId);
      return _envelopeObject(
        response,
        CoverLetter.fromJson,
        fallbackMessage: 'Failed to get cover letter',
      );
    });
  }

  @override
  Future<Either<Failure, List<CoverLetter>>> getCoverLetters() {
    return _guard(() async {
      final response = await _remoteDataSource.getCoverLetters();
      return _envelopeList(
        response,
        CoverLetter.fromJson,
        fallbackMessage: 'Failed to load cover letters',
      );
    });
  }
}

Future<Either<Failure, T>> _guard<T>(
  Future<Either<Failure, T>> Function() action,
) async {
  try {
    return await action();
  } on DioException catch (e) {
    return Left(mapDioError(e));
  } on FormatException catch (e) {
    return Left(
      Failure.serverFailure(message: 'Invalid server response: ${e.message}'),
    );
  } catch (e) {
    return Left(Failure.unknownFailure(message: 'Unexpected error: $e'));
  }
}

Map<String, dynamic> _parseMap(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  throw const FormatException('Expected a JSON object in the response data');
}

List<T> _parseList<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) {
  if (data is! List) {
    throw const FormatException('Expected a JSON array in the response data');
  }
  return data
      .whereType<Map>()
      .map((item) => fromJson(Map<String, dynamic>.from(item)))
      .toList();
}

T _parseObject<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) =>
    fromJson(_parseMap(data));

Failure _envelopeFailure(
  ApiResponseModel<dynamic> apiResponse,
  String fallbackMessage,
) {
  final message = apiResponse.message.trim();
  return Failure.serverFailure(
    message: message.isNotEmpty ? message : fallbackMessage,
  );
}

Either<Failure, T> _envelopeObject<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<T>.fromJson(
    response,
    (data) => _parseObject(data, fromJson),
  );
  final data = apiResponse.data;
  if (data == null) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(data);
}

Either<Failure, List<T>> _envelopeList<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<List<T>>.fromJson(
    response,
    (data) => _parseList(data, fromJson),
  );
  if (apiResponse.isFailure) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(apiResponse.data ?? []);
}

Either<Failure, Map<String, dynamic>> _envelopeMap(
  Map<String, dynamic> response, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<Map<String, dynamic>>.fromJson(
    response,
    _parseMap,
  );
  final data = apiResponse.data;
  if (data == null) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(data);
}

/// Normalizes optional request fields by trimming blanks to null.
String? _clean(String? value) {
  final trimmed = value?.trim();
  return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
}
