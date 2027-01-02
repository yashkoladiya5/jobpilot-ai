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

  // Note: logout is client-side only (the JWT is stateless and the client
  // clears the cached session), and the backend exposes no refresh,
  // forgot/reset-password, or change-password routes — so no constants
  // exist for them. Profile edits use the dedicated auth update routes
  // when the client grows those flows.

  /// Encodes dynamic path segments so ids can never inject extra path
  /// segments or query fragments into a request URL.
  static String _segment(Object id) =>
      Uri.encodeComponent(id.toString().trim());

  static String get jobs => '$_baseUrl/jobs';
  static String jobDetail(String id) => '$_baseUrl/jobs/${_segment(id)}';

  static String get resumes => '$_baseUrl/resumes';
  static String resumeDetail(String id) => '$_baseUrl/resumes/${_segment(id)}';
  static String get uploadResume => '$_baseUrl/resumes/upload';
  static String resumeSetPrimary(String id) =>
      '$_baseUrl/resumes/${_segment(id)}/primary';

  static String get dashboardStats => '$_baseUrl/dashboard/stats';
  static String get jobsAnalytics => '$_baseUrl/jobs/analytics/summary';

  // AI endpoints
  static String resumeAnalyze(String resumeId) =>
      '$_baseUrl/ai/resume/${_segment(resumeId)}/analyze';
  static String resumeAnalysis(String resumeId) =>
      '$_baseUrl/ai/resume/${_segment(resumeId)}/analysis';
  static String get resumeAnalyses => '$_baseUrl/ai/resume/analyses';
  static String get jobAnalyze => '$_baseUrl/ai/job/analyze';
  static String jobAnalysis(String id) =>
      '$_baseUrl/ai/job/analysis/${_segment(id)}';
  static String get jobAnalyses => '$_baseUrl/ai/job/analyses';
  static String get match => '$_baseUrl/ai/match';
  static String matchResult(String id) => '$_baseUrl/ai/match/${_segment(id)}';
  static String interviewGenerate(String jobId) =>
      '$_baseUrl/ai/interview/generate/${_segment(jobId)}';
  static String get interviewSessions => '$_baseUrl/ai/interview/sessions';
  static String interviewSession(String id) =>
      '$_baseUrl/ai/interview/session/${_segment(id)}';
  static String get interviewAnswer => '$_baseUrl/ai/interview/answer';
  static String interviewComplete(String id) =>
      '$_baseUrl/ai/interview/session/${_segment(id)}/complete';
  static String interviewResult(String id) =>
      '$_baseUrl/ai/interview/session/${_segment(id)}/result';
  static String get careerInsights => '$_baseUrl/ai/career/insights';
  static String get careerInsightsHistory =>
      '$_baseUrl/ai/career/insights/history';
  static String get coverLetterGenerate => '$_baseUrl/ai/cover-letter/generate';
  static String coverLetter(String id) =>
      '$_baseUrl/ai/cover-letter/${_segment(id)}';
  static String get coverLetterList => '$_baseUrl/ai/cover-letter/list';

  /// Builds a jobs list request with clamped pagination so callers cannot
  /// request page 0 or an unbounded page size.
  static String jobsPaged({required int page, required int limit}) {
    final safePage = AppConstants.clampPage(page);
    final safeLimit = AppConstants.clampPageSize(limit);
    return '$jobs?page=$safePage&limit=$safeLimit';
  }

  /// Builds a jobs search request with the query encoded so special characters
  /// never break the URL.
  static String jobsSearch(String query, {required int page, required int limit}) {
    final safePage = AppConstants.clampPage(page);
    final safeLimit = AppConstants.clampPageSize(limit);
    final encoded = Uri.encodeQueryComponent(query.trim());
    return '$jobs?search=$encoded&page=$safePage&limit=$safeLimit';
  }

  static String get pipelineAnalytics => '$_baseUrl/analytics/pipeline';
  static String get timelineAnalytics => '$_baseUrl/analytics/timeline';
  static String get skillMatchAnalytics => '$_baseUrl/analytics/skills-match';
  static String get weeklyActivity => '$_baseUrl/analytics/weekly-summary';
  static String get exportAnalyticsReport => '$_baseUrl/analytics/export';
  static String get healthScorecard => '$_baseUrl/analytics/health-scorecard';
  static String get customRangeAnalytics => '$_baseUrl/analytics/custom-range';
  static String get retentionAnalytics => '$_baseUrl/analytics/retention';
  static String get productivityScore =>
      '$_baseUrl/analytics/productivity-score';
  static String get conversionFunnel => '$_baseUrl/analytics/conversion-funnel';
  static String get rejectionAnalytics => '$_baseUrl/analytics/rejections';
  static String get offerAnalytics => '$_baseUrl/analytics/offers';
  static String get interviewAnalytics => '$_baseUrl/analytics/interviews';
  static String get skillsGapAnalytics => '$_baseUrl/analytics/skills-gap';
  static String get careerGrowthAnalytics =>
      '$_baseUrl/analytics/career-growth';
}

class ApiHeaders {
  ApiHeaders._();

  static const String contentType = 'Content-Type';
  static const String accept = 'Accept';
  static const String authorization = 'Authorization';
  static const String acceptLanguage = 'Accept-Language';
  static const String clientVersion = 'X-Client-Version';
  static const String clientPlatform = 'X-Client-Platform';

  static const String appVersion = '1.0.0';

  static Map<String, String> defaultHeaders({
    String? token,
    String? language,
    String? platform,
  }) {
    final headers = <String, String>{
      contentType: 'application/json',
      accept: 'application/json',
      clientVersion: appVersion,
    };
    if (token != null && token.trim().isNotEmpty) {
      headers[authorization] = 'Bearer ${token.trim()}';
    }
    if (language != null && language.trim().isNotEmpty) {
      headers[acceptLanguage] = language.trim();
    }
    if (platform != null && platform.trim().isNotEmpty) {
      headers[clientPlatform] = platform.trim();
    }
    return headers;
  }

  /// True when [headers] carries a non-blank bearer token, used by tests and
  /// interceptors to decide whether a session is attached. The auth scheme is
  /// matched case-insensitively per RFC 7235, and tokens containing embedded
  /// whitespace are rejected as malformed.
  static bool hasBearerToken(Map<String, String> headers) {
    final value = headers[authorization];
    if (value == null) return false;
    final trimmed = value.trim();
    if (trimmed.length <= 7 ||
        trimmed.substring(0, 7).toLowerCase() != 'bearer ') {
      return false;
    }
    final token = trimmed.substring(7).trim();
    return token.isNotEmpty && !RegExp(r'\s').hasMatch(token);
  }

  /// Versions the API envelope so future response-shape changes can be
  /// negotiated instead of silently breaking older clients.
  static const String envelopeVersion = '1';
}
