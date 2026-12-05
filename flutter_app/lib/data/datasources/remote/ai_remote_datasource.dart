import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

@lazySingleton
class AiRemoteDataSource {
  final DioClient _dioClient;
  AiRemoteDataSource(this._dioClient);

  // Resume Analysis
  Future<Map<String, dynamic>> analyzeResume(String resumeId) async {
    final response = await _dioClient.post(
      ApiConstants.resumeAnalyze(resumeId),
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getResumeAnalysis(String resumeId) async {
    final response = await _dioClient.get(
      ApiConstants.resumeAnalysis(resumeId),
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getResumeAnalyses() async {
    final response = await _dioClient.get(ApiConstants.resumeAnalyses);
    return _envelopeData(response.data);
  }

  // Job Analysis
  Future<Map<String, dynamic>> analyzeJobDescription(
    String jobDescription, {
    String? jobId,
  }) async {
    final response = await _dioClient.post(
      ApiConstants.jobAnalyze,
      data: {
        'jobDescription': jobDescription.trim(),
        'jobId': ?_clean(jobId),
      },
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getJobAnalysis(String analysisId) async {
    final response = await _dioClient.get(
      ApiConstants.jobAnalysis(analysisId),
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getJobAnalyses() async {
    final response = await _dioClient.get(ApiConstants.jobAnalyses);
    return _envelopeData(response.data);
  }

  // Resume Matching
  Future<Map<String, dynamic>> matchResumeAndJob(
    String resumeId,
    String jobDescription,
  ) async {
    final response = await _dioClient.post(
      ApiConstants.match,
      data: {
        'resumeId': resumeId.trim(),
        'jobDescription': jobDescription.trim(),
      },
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getMatchResult(String matchId) async {
    final response = await _dioClient.get(ApiConstants.matchResult(matchId));
    return _envelopeData(response.data);
  }

  // Interview Prep
  Future<Map<String, dynamic>> generateInterviewQuestions(String jobId) async {
    final response = await _dioClient.post(
      ApiConstants.interviewGenerate(jobId),
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getInterviewSessions() async {
    final response = await _dioClient.get(ApiConstants.interviewSessions);
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getInterviewSession(String sessionId) async {
    final response = await _dioClient.get(
      ApiConstants.interviewSession(sessionId),
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> submitAnswer(
    String questionId,
    String answer,
  ) async {
    final response = await _dioClient.post(
      ApiConstants.interviewAnswer,
      data: {
        'questionId': questionId.trim(),
        'answer': answer.trim(),
      },
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> completeInterview(String sessionId) async {
    final response = await _dioClient.post(
      ApiConstants.interviewComplete(sessionId),
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getInterviewResult(String sessionId) async {
    final response = await _dioClient.get(
      ApiConstants.interviewResult(sessionId),
    );
    return _envelopeData(response.data);
  }

  // Career Insights
  Future<Map<String, dynamic>> getCareerInsights() async {
    final response = await _dioClient.get(ApiConstants.careerInsights);
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getCareerInsightsHistory() async {
    final response = await _dioClient.get(ApiConstants.careerInsightsHistory);
    return _envelopeData(response.data);
  }

  // Cover Letter
  Future<Map<String, dynamic>> generateCoverLetter(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) async {
    final response = await _dioClient.post(
      ApiConstants.coverLetterGenerate(),
      data: {
        'resumeId': resumeId.trim(),
        'jobDescription': jobDescription.trim(),
        'jobId': ?_clean(jobId),
        'tone': ?_clean(tone),
      },
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getCoverLetter(String id) async {
    final response = await _dioClient.get(ApiConstants.coverLetter(id));
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getCoverLetters() async {
    final response = await _dioClient.get(ApiConstants.coverLetterList);
    return _envelopeData(response.data);
  }
}

/// Trims optional request fields and drops blanks so they are omitted.
String? _clean(String? value) {
  final trimmed = value?.trim();
  return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
}

/// Validates that the response body is a JSON object before handing it to the
/// repository, replacing an uncaught cast error with a catchable
/// [FormatException] when the payload is malformed or empty.
Map<String, dynamic> _envelopeData(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  throw const FormatException(
    'Expected a JSON object response from the server',
  );
}
