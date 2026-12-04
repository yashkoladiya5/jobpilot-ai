import 'dart:io' show Platform;

/// Global application configuration, routing constants, and environment variables.
class AppConstants {
  AppConstants._();

  static const String appName = 'JobPilot AI';
  // Android emulator uses 10.0.2.2 to reach host machine.
  // If it doesn't work on your setup, replace with your Mac's LAN IP.
  static const String _androidHost = '192.168.1.13';
  static const String _localHost = 'localhost';

  static String get apiBaseUrl {
    if (Platform.isAndroid) return 'http://$_androidHost:3000/api';
    return 'http://$_localHost:3000/api';
  }

  static const String authTokenKey = 'auth_token';
  static const String refreshTokenKey = 'refresh_token';
  static const String userKey = 'user_data';
  static const String onboardingDoneKey = 'onboarding_done';
  static const String themeModeKey = 'app_theme_mode';
  static const String languageKey = 'app_language_code';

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
  
  // Analytics and tracking
  static const String analyticsDashboardRoute = '/analytics/dashboard';
  static const String analyticsSkillsMatchRoute = '/analytics/skills-match';
  static const String interviewPrepRoute = '/ai/interview-prep';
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
}

/// Contains standardized padding, margin, and size constants for consistent UI.
class AppLayoutConstants {
  AppLayoutConstants._();

  static const double paddingSmall = 8.0;
  static const double paddingMedium = 16.0;
  static const double paddingLarge = 24.0;
  static const double paddingExtraLarge = 32.0;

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
}

/// Retry and polling behaviour for network-bound operations.
class AppRetryConstants {
  AppRetryConstants._();

  static const int maxRetries = 3;
  static const Duration initialBackoff = Duration(milliseconds: 500);
  static const Duration maxBackoff = Duration(seconds: 4);
  static const Duration searchDebounce = Duration(milliseconds: 350);
}
