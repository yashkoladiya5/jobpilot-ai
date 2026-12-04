import 'package:jobpilot_ai/core/constants/app_constants.dart';

/// Centralized repository for all backend API endpoints.
/// Simplifies route management across the application layer.
class ApiConstants {
  ApiConstants._();

  static String get _baseUrl {
    return AppConstants.apiBaseUrl;
  }

  static String get login => '$_baseUrl/auth/login';
  static String get register => '$_baseUrl/auth/register';
  static String get me => '$_baseUrl/auth/me';
  static String get logout => '$_baseUrl/auth/logout';
  static String get refresh => '$_baseUrl/auth/refresh';
  static String get forgotPassword => '$_baseUrl/auth/forgot-password';
  static String get resetPassword => '$_baseUrl/auth/reset-password';
  static String get changePassword => '$_baseUrl/auth/change-password';
  static String get updateProfile => '$_baseUrl/auth/update-profile';

  static String get jobs => '$_baseUrl/jobs';
  static String jobDetail(String id) => '$_baseUrl/jobs/$id';

  static String get resumes => '$_baseUrl/resumes';
  static String resumeDetail(String id) => '$_baseUrl/resumes/$id';
  static String get uploadResume => '$_baseUrl/resumes/upload';
  static String resumeSetPrimary(String id) => '$_baseUrl/resumes/$id/primary';

  static String get dashboardStats => '$_baseUrl/dashboard/stats';

  // AI endpoints
  static String resumeAnalyze(String resumeId) => '$_baseUrl/ai/resume/$resumeId/analyze';
  static String resumeAnalysis(String resumeId) => '$_baseUrl/ai/resume/$resumeId/analysis';
  static String get resumeAnalyses => '$_baseUrl/ai/resume/analyses';
  static String get jobAnalyze => '$_baseUrl/ai/job/analyze';
  static String jobAnalysis(String id) => '$_baseUrl/ai/job/analysis/$id';
  static String get jobAnalyses => '$_baseUrl/ai/job/analyses';
  static String get match => '$_baseUrl/ai/match';
  static String matchResult(String id) => '$_baseUrl/ai/match/$id';
  static String interviewGenerate(String jobId) => '$_baseUrl/ai/interview/generate/$jobId';
  static String get interviewSessions => '$_baseUrl/ai/interview/sessions';
  static String interviewSession(String id) => '$_baseUrl/ai/interview/session/$id';
  static String get interviewAnswer => '$_baseUrl/ai/interview/answer';
  static String interviewComplete(String id) => '$_baseUrl/ai/interview/complete/$id';
  static String interviewResult(String id) => '$_baseUrl/ai/interview/result/$id';
  static String get careerInsights => '$_baseUrl/ai/career/insights';
  static String get careerInsightsHistory => '$_baseUrl/ai/career/insights/history';
  static String coverLetterGenerate() => '$_baseUrl/ai/cover-letter/generate';
  static String coverLetter(String id) => '$_baseUrl/ai/cover-letter/$id';
  static String get coverLetterList => '$_baseUrl/ai/cover-letter/list';

  static String get pipelineAnalytics => '$_baseUrl/analytics/pipeline';
  static String get timelineAnalytics => '$_baseUrl/analytics/timeline';
  static String get skillMatchAnalytics => '$_baseUrl/analytics/skills-match';
  static String get weeklyActivity => '$_baseUrl/analytics/weekly-summary';
  static String get exportAnalyticsReport => '$_baseUrl/analytics/export';
  static String get healthScorecard => '$_baseUrl/analytics/health-scorecard';
}

class ApiHeaders {
  ApiHeaders._();

  static const String contentType = 'Content-Type';
  static const String accept = 'Accept';
  static const String authorization = 'Authorization';
  static const String acceptLanguage = 'Accept-Language';
  static const String clientVersion = 'X-Client-Version';
  static const String clientPlatform = 'X-Client-Platform';
  
  static Map<String, String> defaultHeaders({String? token}) {
    final headers = {
      contentType: 'application/json',
      accept: 'application/json',
    };
    if (token != null) {
      headers[authorization] = 'Bearer $token';
    }
    return headers;
  }
}
