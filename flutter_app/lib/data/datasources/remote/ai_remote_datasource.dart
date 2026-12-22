import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

@lazySingleton
class AiRemoteDataSource {
  final DioClient _dioClient;
  AiRemoteDataSource(this._dioClient);

  // -----------------------------------------------------------------------
  // Shared request helpers
  //
  // Every AI call funnels through these so the envelope is normalized the
  // same way everywhere, and a malformed payload reports the endpoint that
  // produced it instead of a generic parse error.
  // -----------------------------------------------------------------------

  Future<Map<String, dynamic>> _get(String path) async {
    final response = await _dioClient.get(path);
    return asJsonMap(response.data, endpoint: path);
  }

  Future<Map<String, dynamic>> _post(
    String path, {
    Map<String, dynamic>? data,
  }) async {
    final response = await _dioClient.post(path, data: data);
    return asJsonMap(response.data, endpoint: path);
  }

  // Resume Analysis
  Future<Map<String, dynamic>> analyzeResume(String resumeId) =>
      _post(ApiConstants.resumeAnalyze(resumeId.trim()));

  Future<Map<String, dynamic>> getResumeAnalysis(String resumeId) =>
      _get(ApiConstants.resumeAnalysis(resumeId.trim()));

  Future<Map<String, dynamic>> getResumeAnalyses() =>
      _get(ApiConstants.resumeAnalyses);

  // Job Analysis
  Future<Map<String, dynamic>> analyzeJobDescription(
    String jobDescription, {
    String? jobId,
  }) =>
      _post(
        ApiConstants.jobAnalyze,
        data: {'jobDescription': jobDescription.trim(), 'jobId': ?_clean(jobId)},
      );

  Future<Map<String, dynamic>> getJobAnalysis(String analysisId) =>
      _get(ApiConstants.jobAnalysis(analysisId.trim()));

  Future<Map<String, dynamic>> getJobAnalyses() => _get(ApiConstants.jobAnalyses);

  // Resume Matching
  Future<Map<String, dynamic>> matchResumeAndJob(
    String resumeId,
    String jobDescription,
  ) =>
      _post(
        ApiConstants.match,
        data: {
          'resumeId': resumeId.trim(),
          'jobDescription': jobDescription.trim(),
        },
      );

  Future<Map<String, dynamic>> getMatchResult(String matchId) =>
      _get(ApiConstants.matchResult(matchId.trim()));

  // Interview Prep
  Future<Map<String, dynamic>> generateInterviewQuestions(String jobId) {
    // Fail before building the URL: a blank id would otherwise produce a
    // doubled path segment ("/interview//generate") that the backend rejects
    // with an opaque 404.
    final cleanJobId = jobId.trim();
    if (cleanJobId.isEmpty) {
      throw const FormatException(
        'A job id is required to generate interview questions',
      );
    }
    return _post(ApiConstants.interviewGenerate(cleanJobId));
  }

  Future<Map<String, dynamic>> getInterviewSessions() =>
      _get(ApiConstants.interviewSessions);

  Future<Map<String, dynamic>> getInterviewSession(String sessionId) =>
      _get(ApiConstants.interviewSession(sessionId.trim()));

  Future<Map<String, dynamic>> submitAnswer(
    String questionId,
    String answer,
  ) =>
      _post(
        ApiConstants.interviewAnswer,
        data: {'questionId': questionId.trim(), 'answer': answer.trim()},
      );

  Future<Map<String, dynamic>> completeInterview(String sessionId) =>
      _post(ApiConstants.interviewComplete(sessionId.trim()));

  Future<Map<String, dynamic>> getInterviewResult(String sessionId) =>
      _get(ApiConstants.interviewResult(sessionId.trim()));

  // Career Insights
  Future<Map<String, dynamic>> getCareerInsights() =>
      _get(ApiConstants.careerInsights);

  Future<Map<String, dynamic>> getCareerInsightsHistory() =>
      _get(ApiConstants.careerInsightsHistory);

  // Cover Letter
  Future<Map<String, dynamic>> generateCoverLetter(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) {
    final cleanResumeId = resumeId.trim();
    final cleanDescription = jobDescription.trim();
    if (cleanResumeId.isEmpty || cleanDescription.isEmpty) {
      throw const FormatException(
        'A resume and job description are required to generate a cover letter',
      );
    }
    return _post(
      ApiConstants.coverLetterGenerate,
      data: {
        'resumeId': cleanResumeId,
        'jobDescription': cleanDescription,
        'jobId': ?_clean(jobId),
        'tone': ?_clean(tone),
      },
    );
  }

  Future<Map<String, dynamic>> getCoverLetter(String id) =>
      _get(ApiConstants.coverLetter(id.trim()));

  Future<Map<String, dynamic>> getCoverLetters() =>
      _get(ApiConstants.coverLetterList);
}

/// Trims optional request fields and drops blanks so they are omitted.
String? _clean(String? value) {
  final trimmed = value?.trim();
  return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
}