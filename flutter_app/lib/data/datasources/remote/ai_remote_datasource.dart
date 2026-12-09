import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

@lazySingleton
class AiRemoteDataSource {
  final DioClient _dioClient;
  AiRemoteDataSource(this._dioClient);

  // Resume Analysis
  Future<Map<String, dynamic>> analyzeResume(String resumeId) async {
    final response = await _dioClient.post(
      ApiConstants.resumeAnalyze(resumeId),
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getResumeAnalysis(String resumeId) async {
    final response = await _dioClient.get(
      ApiConstants.resumeAnalysis(resumeId),
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getResumeAnalyses() async {
    final response = await _dioClient.get(ApiConstants.resumeAnalyses);
    return asJsonMap(response.data);
  }

  // Job Analysis
  Future<Map<String, dynamic>> analyzeJobDescription(
    String jobDescription, {
    String? jobId,
  }) async {
    final response = await _dioClient.post(
      ApiConstants.jobAnalyze,
      data: {'jobDescription': jobDescription.trim(), 'jobId': ?_clean(jobId)},
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getJobAnalysis(String analysisId) async {
    final response = await _dioClient.get(ApiConstants.jobAnalysis(analysisId));
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getJobAnalyses() async {
    final response = await _dioClient.get(ApiConstants.jobAnalyses);
    return asJsonMap(response.data);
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
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getMatchResult(String matchId) async {
    final response = await _dioClient.get(ApiConstants.matchResult(matchId));
    return asJsonMap(response.data);
  }

  // Interview Prep
  Future<Map<String, dynamic>> generateInterviewQuestions(String jobId) async {
    final response = await _dioClient.post(
      ApiConstants.interviewGenerate(jobId),
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getInterviewSessions() async {
    final response = await _dioClient.get(ApiConstants.interviewSessions);
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getInterviewSession(String sessionId) async {
    final response = await _dioClient.get(
      ApiConstants.interviewSession(sessionId),
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> submitAnswer(
    String questionId,
    String answer,
  ) async {
    final response = await _dioClient.post(
      ApiConstants.interviewAnswer,
      data: {'questionId': questionId.trim(), 'answer': answer.trim()},
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> completeInterview(String sessionId) async {
    final response = await _dioClient.post(
      ApiConstants.interviewComplete(sessionId),
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getInterviewResult(String sessionId) async {
    final response = await _dioClient.get(
      ApiConstants.interviewResult(sessionId),
    );
    return asJsonMap(response.data);
  }

  // Career Insights
  Future<Map<String, dynamic>> getCareerInsights() async {
    final response = await _dioClient.get(ApiConstants.careerInsights);
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getCareerInsightsHistory() async {
    final response = await _dioClient.get(ApiConstants.careerInsightsHistory);
    return asJsonMap(response.data);
  }

  // Cover Letter
  Future<Map<String, dynamic>> generateCoverLetter(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) async {
    final cleanResumeId = resumeId.trim();
    final cleanDescription = jobDescription.trim();
    if (cleanResumeId.isEmpty || cleanDescription.isEmpty) {
      throw const FormatException(
        'A resume and job description are required to generate a cover letter',
      );
    }
    final response = await _dioClient.post(
      ApiConstants.coverLetterGenerate,
      data: {
        'resumeId': cleanResumeId,
        'jobDescription': cleanDescription,
        'jobId': ?_clean(jobId),
        'tone': ?_clean(tone),
      },
    );
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getCoverLetter(String id) async {
    final response = await _dioClient.get(ApiConstants.coverLetter(id));
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getCoverLetters() async {
    final response = await _dioClient.get(ApiConstants.coverLetterList);
    return asJsonMap(response.data);
  }
}

/// Trims optional request fields and drops blanks so they are omitted.
String? _clean(String? value) {
  final trimmed = value?.trim();
  return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
}
