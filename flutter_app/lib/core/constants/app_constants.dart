import 'dart:io' show Platform;

import 'package:flutter/material.dart' show BuildContext, MediaQuery;

/// Global application configuration, routing constants, and environment variables.
class AppConstants {
  AppConstants._();

  static const String appName = 'JobPilot AI';
  // Android emulator uses 10.0.2.2 to reach the host machine. Physical
  // devices should pass their machine's LAN address through API_BASE_URL
  // instead of relying on a developer-specific default.
  static const String _androidHost = '10.0.2.2';
  static const String _localHost = 'localhost';

  /// Build-time override, e.g.
  /// `flutter run --dart-define=API_BASE_URL=https://api.example.com/api`.
  /// Takes precedence over the emulator/local defaults so release builds and
  /// physical devices never ship pointing at a developer machine.
  static const String _apiBaseUrlOverride = String.fromEnvironment(
    'API_BASE_URL',
  );

  static String get apiBaseUrl {
    final override = _apiBaseUrlOverride.trim();
    if (override.isNotEmpty) {
      // Strip trailing slashes so callers can safely append `/auth/login`
      // without producing double slashes that some proxies reject.
      return override.replaceFirst(RegExp(r'/+$'), '');
    }
    if (Platform.isAndroid) return 'http://$_androidHost:3000/api';
    return 'http://$_localHost:3000/api';
  }

  static const String authTokenKey = 'auth_token';
  static const String refreshTokenKey = 'refresh_token';
  static const String userKey = 'user_data';
  static const String onboardingDoneKey = 'onboarding_done';
  static const String themeModeKey = 'app_theme_mode';
  static const String languageKey = 'app_language_code';

  /// Fallback language tag sent as `Accept-Language` until the user picks a
  /// locale; keeps the header stable for backends that negotiate copy.
  static const String defaultLanguageCode = 'en';

  /// Query parameter used to carry the original destination through the
  /// login screen after an auth redirect.
  static const String redirectFromKey = 'from';

  static const String splashRoute = '/splash';
  static const String onboardingRoute = '/onboarding';
  static const String loginRoute = '/login';
  static const String registerRoute = '/register';
  static const String dashboardRoute = '/dashboard';
  static const String jobsRoute = '/jobs';
  static const String jobCreateRoute = '/jobs/create';
  static const String jobDetailRoute = '/jobs/:id';
  static const String jobEditRoute = '/jobs/:id/edit';
  static const String resumesRoute = '/resumes';
  static const String profileRoute = '/profile';
  static const String settingsRoute = '/settings';
  static const String aiHubRoute = '/ai';
  static const String aiCoverLetterRoute = '/ai/cover-letter';
  static const String aiMatchingRoute = '/ai/matching';
  static const String aiJobAnalysisRoute = '/ai/job-analysis';
  static const String aiResumeAnalysisRoute = '/ai/resume-analysis';
  static const String aiInterviewSessionsRoute = '/ai/interview/sessions';
  static const String aiCareerInsightsRoute = '/ai/career-insights';
  static const String aiPipelineRoute = '$aiHubRoute/pipeline';

  /// Builds a deep link to a single interview session with the id encoded so
  /// it can never add path segments or query parameters.
  static String aiInterviewSessionRoute(String id) =>
      '$aiHubRoute/interview/session/${Uri.encodeComponent(id)}';

  /// Builds a deep link to a completed interview's result screen.
  static String aiInterviewResultRoute(String id) =>
      '$aiHubRoute/interview/result/${Uri.encodeComponent(id)}';

  // Analytics and tracking
  static const String analyticsDashboardRoute = '/analytics/dashboard';
  static const String analyticsSkillsMatchRoute = '/analytics/skills-match';
  static const String interviewPrepRoute = '/ai/interview-prep';

  // Resume upload constraints mirrored by the backend multer configuration.
  static const int maxResumeFileSizeBytes = 10 * 1024 * 1024;

  /// Human-readable version of [maxResumeFileSizeBytes] for error copy.
  static const int maxResumeFileSizeMb = 10;

  /// Rounds a byte count up to whole megabytes for user-facing copy.
  static int megabytesFor(int bytes) =>
      bytes <= 0 ? 0 : ((bytes + (1024 * 1024) - 1) ~/ (1024 * 1024));

  /// Human-readable file size used in upload and resume-list copy. Returns
  /// "0 B" for non-positive counts so negative sizes never render as "-5 KB".
  static String formatFileSize(int bytes) {
    if (bytes <= 0) return '0 B';
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) {
      return '${(bytes / 1024).toStringAsFixed(1)} KB';
    }
    if (bytes < 1024 * 1024 * 1024) {
      return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
    }
    return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(1)} GB';
  }
  static const List<String> allowedResumeMimeTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  ];

  /// Normalizes a MIME type from pickers/uploaders (which may include
  /// parameters such as `; charset=utf-8`) and reports whether it is allowed.
  static bool isAllowedResumeMimeType(String? mimeType) {
    final normalized = normalizeResumeMimeType(mimeType);
    return normalized.isNotEmpty &&
        allowedResumeMimeTypes.contains(normalized);
  }

  /// Lower-cased MIME type without parameters, or an empty string when absent.
  static String normalizeResumeMimeType(String? mimeType) {
    final raw = mimeType?.trim().toLowerCase() ?? '';
    if (raw.isEmpty) return '';
    final separator = raw.indexOf(';');
    return (separator == -1 ? raw : raw.substring(0, separator)).trim();
  }

  /// Canonical file extension (including dot) for a supported resume MIME
  /// type, or an empty string when the type is unknown.
  static String resumeExtensionForMime(String? mimeType) {
    switch (normalizeResumeMimeType(mimeType)) {
      case 'application/pdf':
        return '.pdf';
      case 'application/msword':
        return '.doc';
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        return '.docx';
      case 'text/plain':
        return '.txt';
      default:
        return '';
    }
  }

  // Pagination defaults shared by list repositories.
  static const int defaultPageSize = 20;
  static const int maxPageSize = 100;

  /// Clamps a requested page size into the supported [1, maxPageSize] range so
  /// callers cannot ask the backend for an unbounded list.
  static int clampPageSize(int requested) =>
      requested.clamp(1, maxPageSize);

  /// Clamps a requested 1-based page number to at least 1.
  static int clampPage(int requested) => requested < 1 ? 1 : requested;

  // Field limits mirrored by the backend Zod schemas so the client rejects
  // over-long input before it leaves the device.
  static const int maxCompanyNameLength = 120;
  static const int maxRoleLength = 120;
  static const int maxLocationLength = 160;
  static const int maxSalaryRangeLength = 100;
  static const int maxNotesLength = 2000;
  static const int maxSearchQueryLength = 120;
}

/// Standard animation and request duration constants for consistent motion.
class AppTimingConstants {
  AppTimingConstants._();

  static const Duration animationShort = Duration(milliseconds: 150);
  static const Duration animationMedium = Duration(milliseconds: 300);
  static const Duration animationLong = Duration(milliseconds: 500);
  static const Duration shimmerCycle = Duration(milliseconds: 1200);
  static const Duration snackBarShort = Duration(seconds: 2);
  static const Duration snackBarLong = Duration(seconds: 4);
  static const Duration errorBanner = Duration(seconds: 6);

  /// Returns [duration] or [Duration.zero] when the platform asks to reduce
  /// motion, so callers can keep a single animation path.
  static Duration respectingMotion(BuildContext context, Duration duration) {
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return reduceMotion ? Duration.zero : duration;
  }
}

/// Contains standardized padding, margin, and size constants for consistent UI.
class AppLayoutConstants {
  AppLayoutConstants._();

  static const double paddingSmall = 8.0;
  static const double paddingMedium = 16.0;
  static const double paddingLarge = 24.0;
  static const double paddingExtraLarge = 32.0;

  static const double spacingXs = 4.0;
  static const double spacingSm = 8.0;
  static const double spacingMd = 16.0;
  static const double spacingLg = 24.0;
  static const double spacingXl = 32.0;

  static const double borderRadiusSmall = 4.0;
  static const double borderRadiusMedium = 8.0;
  static const double borderRadiusLarge = 12.0;
  static const double borderRadiusExtraLarge = 16.0;

  static const double iconSizeSmall = 16.0;
  static const double iconSizeMedium = 24.0;
  static const double iconSizeLarge = 32.0;
}

/// Responsive breakpoints shared by adaptive layouts across the app.
class AppBreakpoints {
  AppBreakpoints._();

  static const double compact = 600;
  static const double medium = 840;
  static const double expanded = 1200;

  static const int kanbanCrossAxisCountCompact = 1;
  static const int kanbanCrossAxisCountMedium = 2;
  static const int kanbanCrossAxisCountExpanded = 3;

  /// Resolves the number of board columns for a given viewport width.
  static int columnsFor(double width) {
    if (width >= expanded) return kanbanCrossAxisCountExpanded;
    if (width >= medium) return kanbanCrossAxisCountMedium;
    return kanbanCrossAxisCountCompact;
  }

  /// True when the viewport is narrow enough to use single-column layouts.
  static bool isCompact(double width) => width < compact;

  /// True when the viewport is wide enough for side-by-side panes (e.g. list +
  /// detail) rather than a stacked phone layout.
  static bool isWide(double width) => width >= medium;

  /// Number of stat/metric tiles that fit comfortably in a responsive grid at
  /// the given width, kept between 2 and 4.
  static int statColumnsFor(double width) {
    if (width >= expanded) return 4;
    if (width >= medium) return 3;
    return 2;
  }
}

/// Retry and polling behaviour for network-bound operations.
class AppRetryConstants {
  AppRetryConstants._();

  static const int maxRetries = 3;
  static const Duration initialBackoff = Duration(milliseconds: 500);
  static const Duration maxBackoff = Duration(seconds: 4);
  static const Duration searchDebounce = Duration(milliseconds: 350);
}
