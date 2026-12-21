import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/di/injection.dart';
import 'package:jobpilot_ai/core/theme/app_theme.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/router/app_router.dart';
import 'package:jobpilot_ai/router/auth_guard.dart';

/// The root widget of the JobPilot AI application.
/// It provides the global Bloc providers, routing, and theming.
class JobPilotApp extends StatefulWidget {
  const JobPilotApp({super.key});

  @override
  State<JobPilotApp> createState() => _JobPilotAppState();
}

class _JobPilotAppState extends State<JobPilotApp> {
  ThemeMode _themeMode = ThemeMode.system;
  late final AuthGuard _authGuard;
  late final AppRouter _appRouter;

  @override
  void initState() {
    super.initState();
    // Keep one router (and navigation stack) for the app's lifetime instead
    // of rebuilding it on every theme change or rebuild.
    _authGuard = AuthGuard();
    _appRouter = AppRouter(authGuard: _authGuard);
    _loadThemeMode();
  }

  Future<void> _loadThemeMode() async {
    String? mode;
    try {
      // Bound the secure-storage read so a hanging platform channel cannot
      // delay the first frame; the system theme is a safe fallback.
      mode = await const FlutterSecureStorage()
          .read(key: AppConstants.themeModeKey)
          .timeout(const Duration(seconds: 3));
    } catch (_) {
      // A storage failure or timeout should never block startup.
      mode = null;
    }
    if (!mounted || mode == null) return;
    setState(() => _themeMode = _themeModeFromName(mode!));
  }

  ThemeMode _themeModeFromName(String value) {
    return switch (value) {
      'dark' => ThemeMode.dark,
      'light' => ThemeMode.light,
      _ => ThemeMode.system,
    };
  }

  /// Persists the user's theme preference and applies it immediately.
  Future<void> updateThemeMode(ThemeMode mode) async {
    if (!mounted) return;
    setState(() => _themeMode = mode);
    try {
      await const FlutterSecureStorage().write(
        key: AppConstants.themeModeKey,
        value: mode.name,
      );
    } catch (_) {
      // Preference persistence is best-effort; the in-memory choice stands.
    }
  }

  @override
  Widget build(BuildContext context) {
    // Skip the cross-fade when the platform asks for reduced motion; the
    // theme still changes, it just changes instantly.
    final reduceMotion = WidgetsBinding
        .instance
        .platformDispatcher
        .accessibilityFeatures
        .disableAnimations;
    // Provide all the necessary BLoCs at the root of the widget tree.
    return MultiBlocProvider(
      providers: [
        BlocProvider<AuthBloc>(create: (_) => getIt<AuthBloc>()),
        BlocProvider<DashboardBloc>(create: (_) => getIt<DashboardBloc>()),
        BlocProvider<JobBloc>(create: (_) => getIt<JobBloc>()),
        BlocProvider<ResumeBloc>(create: (_) => getIt<ResumeBloc>()),
        BlocProvider<AiResumeBloc>(create: (_) => getIt<AiResumeBloc>()),
        BlocProvider<AiJobBloc>(create: (_) => getIt<AiJobBloc>()),
        BlocProvider<AiMatchBloc>(create: (_) => getIt<AiMatchBloc>()),
        BlocProvider<InterviewBloc>(create: (_) => getIt<InterviewBloc>()),
        BlocProvider<CareerInsightsBloc>(
          create: (_) => getIt<CareerInsightsBloc>(),
        ),
        BlocProvider<AnalyticsBloc>(create: (_) => getIt<AnalyticsBloc>()),
        BlocProvider<CoverLetterBloc>(create: (_) => getIt<CoverLetterBloc>()),
      ],
      child: MaterialApp.router(
        title: 'JobPilot AI',
        builder: (context, child) {
          // Status and navigation bar icons must follow the active theme;
          // dark icons on a dark background are unreadable.
          final isDark = Theme.of(context).brightness == Brightness.dark;
          return AnnotatedRegion<SystemUiOverlayStyle>(
            value: SystemUiOverlayStyle(
              statusBarColor: Colors.transparent,
              statusBarIconBrightness:
                  isDark ? Brightness.light : Brightness.dark,
              statusBarBrightness:
                  isDark ? Brightness.dark : Brightness.light,
              systemNavigationBarColor: Colors.transparent,
              systemNavigationBarIconBrightness:
                  isDark ? Brightness.light : Brightness.dark,
              systemNavigationBarContrastEnforced: false,
            ),
            child: MediaQuery(
              // Clamp large system font scaling instead of forcing 1.0 so
              // users keep some accessibility scaling without breaking
              // dense layouts.
              data: MediaQuery.of(context).copyWith(
                textScaler: MediaQuery.textScalerOf(
                  context,
                ).clamp(minScaleFactor: 0.9, maxScaleFactor: 1.5),
              ),
              child: child!,
            ),
          );
        },
        debugShowCheckedModeBanner: false,
        // Match the SDK/theme transition instead of snapping between themes.
        themeAnimationDuration: reduceMotion
            ? Duration.zero
            : const Duration(milliseconds: 250),
        themeAnimationCurve: Curves.easeInOut,
        // Allow drag-to-scroll on desktop/web where there is no touch surface.
        scrollBehavior: const MaterialScrollBehavior().copyWith(
          dragDevices: {
            PointerDeviceKind.touch,
            PointerDeviceKind.mouse,
            PointerDeviceKind.trackpad,
            PointerDeviceKind.stylus,
          },
        ),
        theme: AppTheme.lightTheme,
        darkTheme: AppTheme.darkTheme,
        themeMode: _themeMode,
        routerConfig: _appRouter.router,
      ),
    );
  }
}
