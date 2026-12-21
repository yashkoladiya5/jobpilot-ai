import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/pages/ai/ai_hub_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/career_insights_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letter_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letters_list_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/interview_result_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/interview_session_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/interview_sessions_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/job_analyses_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/job_analysis_detail_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/job_analysis_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/matching_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/resume_analyses_screen.dart';
import 'package:jobpilot_ai/presentation/pages/ai/resume_analysis_screen.dart';
import 'package:jobpilot_ai/presentation/pages/analytics/analytics_screen.dart';
import 'package:jobpilot_ai/presentation/pages/dashboard/dashboard_screen.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/add_job_screen.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/edit_job_screen.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/job_detail_screen.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/jobs_list_screen.dart';
import 'package:jobpilot_ai/presentation/pages/login/login_screen.dart';
import 'package:jobpilot_ai/presentation/pages/onboarding/onboarding_screen.dart';
import 'package:jobpilot_ai/presentation/pages/register/register_screen.dart';
import 'package:jobpilot_ai/presentation/pages/resume/resume_screen.dart';
import 'package:jobpilot_ai/presentation/pages/splash/splash_screen.dart';
import 'package:jobpilot_ai/router/auth_guard.dart';

class AppRouter {
  final AuthGuard authGuard;

  AppRouter({required this.authGuard});

  late final GoRouter router = GoRouter(
    initialLocation: AppConstants.splashRoute,
    redirect: (context, state) => authGuard.guard(context, state),
    // Friendly fallback instead of a blank screen for unmatched deep links.
    // Raw error text can contain internal paths or stack details, so it is
    // only surfaced in debug builds.
    errorBuilder: (context, state) => _RouteErrorPage(
      detail: kDebugMode ? state.error?.toString() : null,
    ),
    routes: [
      GoRoute(
        path: AppConstants.onboardingRoute,
        name: 'onboarding',
        builder: (context, state) => const OnboardingScreen(),
      ),
      GoRoute(
        path: AppConstants.splashRoute,
        name: 'splash',
        builder: (context, state) => const SplashScreen(),
      ),
      GoRoute(
        path: AppConstants.loginRoute,
        name: 'login',
        builder: (context, state) => LoginScreen(
          redirectTo: state.uri.queryParameters[AppConstants.redirectFromKey],
        ),
      ),
      GoRoute(
        path: AppConstants.registerRoute,
        name: 'register',
        builder: (context, state) => const RegisterScreen(),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) =>
            AppShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppConstants.dashboardRoute,
                name: 'dashboard',
                builder: (context, state) => const DashboardScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppConstants.jobsRoute,
                name: 'jobs',
                builder: (context, state) => const JobsListScreen(),
                routes: [
                  GoRoute(
                    path: 'create',
                    name: 'jobCreate',
                    builder: (context, state) => const AddJobScreen(),
                  ),
                  GoRoute(
                    path: ':id',
                    name: 'jobDetail',
                    builder: (context, state) {
                      final id = state.pathParameters['id']!;
                      return JobDetailScreen(jobId: id);
                    },
                    routes: [
                      GoRoute(
                        path: 'edit',
                        name: 'jobEdit',
                        builder: (context, state) {
                          final extra = state.extra;
                          if (extra is! JobApplication) {
                            // A missing/invalid extra (e.g. after a process
                            // restore) must not crash with a cast error.
                            return const Scaffold(
                              body: Center(
                                child: Text('Job context unavailable. Go back and retry.'),
                              ),
                            );
                          }
                          return EditJobScreen(job: extra);
                        },
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: AppConstants.resumesRoute,
                name: 'resumes',
                builder: (context, state) => const ResumeScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/ai',
                name: 'aiHub',
                builder: (context, state) => const AiHubScreen(),
                routes: [
                  GoRoute(
                    path: 'resume/analyses',
                    name: 'resumeAnalyses',
                    builder: (context, state) => const ResumeAnalysesScreen(),
                  ),
                  GoRoute(
                    path: 'resume/:resumeId/analysis',
                    name: 'resumeAnalysis',
                    builder: (context, state) => ResumeAnalysisScreen(
                      resumeId: state.pathParameters['resumeId']!,
                    ),
                  ),
                  GoRoute(
                    path: 'job/analyze',
                    name: 'jobAnalyze',
                    builder: (context, state) => const JobAnalysisScreen(),
                  ),
                  GoRoute(
                    path: 'job/analysis/:analysisId',
                    name: 'jobAnalysisDetail',
                    builder: (context, state) => JobAnalysisDetailScreen(
                      analysisId: state.pathParameters['analysisId']!,
                    ),
                  ),
                  GoRoute(
                    path: 'job/analyses',
                    name: 'jobAnalyses',
                    builder: (context, state) => const JobAnalysesScreen(),
                  ),
                  GoRoute(
                    path: 'match',
                    name: 'aiMatch',
                    builder: (context, state) => const MatchingScreen(),
                  ),
                  GoRoute(
                    path: 'interview/sessions',
                    name: 'interviewSessions',
                    builder: (context, state) => const InterviewSessionsScreen(),
                  ),
                  GoRoute(
                    path: 'interview/session/:sessionId',
                    name: 'interviewSession',
                    builder: (context, state) => InterviewSessionScreen(
                      sessionId: state.pathParameters['sessionId']!,
                    ),
                  ),
                  GoRoute(
                    path: 'interview/result/:sessionId',
                    name: 'interviewResult',
                    builder: (context, state) => InterviewResultScreen(
                      sessionId: state.pathParameters['sessionId']!,
                    ),
                  ),
                  GoRoute(
                    path: 'insights',
                    name: 'careerInsights',
                    builder: (context, state) => const CareerInsightsScreen(),
                  ),
                  GoRoute(
                    path: 'cover-letter',
                    name: 'coverLetter',
                    builder: (context, state) => const CoverLetterScreen(),
                  ),
                  GoRoute(
                    path: 'cover-letters',
                    name: 'coverLetters',
                    builder: (context, state) => const CoverLettersListScreen(),
                  ),
                  GoRoute(
                    path: 'pipeline',
                    name: 'pipelineAnalytics',
                    builder: (context, state) => const AnalyticsScreen(),
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    ],
  );
}

/// Full-screen fallback shown when navigation cannot resolve a destination.
class _RouteErrorPage extends StatelessWidget {
  final String? detail;

  const _RouteErrorPage({this.detail});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Page Not Found')),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: constraints.maxHeight - 48,
                maxWidth: 480,
              ),
              child: Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      Icons.map_outlined,
                      size: 64,
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.3),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'This page does not exist',
                      style: theme.textTheme.titleMedium,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      detail ?? 'The link you followed may be broken.',
                      textAlign: TextAlign.center,
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: () => context.go(AppConstants.dashboardRoute),
                      icon: const Icon(Icons.home_outlined, size: 18),
                      label: const Text('Back to Dashboard'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class AppShell extends StatelessWidget {
  final StatefulNavigationShell navigationShell;

  const AppShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: navigationShell.currentIndex,
        type: BottomNavigationBarType.fixed,
        backgroundColor: isDark ? AppColors.darkSurface : AppColors.surface,
        selectedItemColor: theme.colorScheme.primary,
        unselectedItemColor: isDark
            ? AppColors.darkTextSecondary
            : AppColors.textSecondary,
        elevation: isDark ? 0 : 8,
        onTap: (index) => navigationShell.goBranch(
          index,
          initialLocation: index == navigationShell.currentIndex,
        ),
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.dashboard_outlined),
            activeIcon: Icon(Icons.dashboard),
            label: 'Dashboard',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.work_outline),
            activeIcon: Icon(Icons.work),
            label: 'Jobs',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.description_outlined),
            activeIcon: Icon(Icons.description),
            label: 'Resumes',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.auto_awesome_outlined),
            activeIcon: Icon(Icons.auto_awesome),
            label: 'AI Hub',
          ),
        ],
      ),
    );
  }
}
