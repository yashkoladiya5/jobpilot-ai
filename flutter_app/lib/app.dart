import 'package:flutter/material.dart';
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

  @override
  void initState() {
    super.initState();
    _loadThemeMode();
  }

  Future<void> _loadThemeMode() async {
    final mode = await const FlutterSecureStorage()
        .read(key: AppConstants.themeModeKey);
    if (!mounted || mode == null) return;
    setState(() {
      _themeMode = switch (mode) {
        'dark' => ThemeMode.dark,
        'light' => ThemeMode.light,
        _ => ThemeMode.system,
      };
    });
  }

  /// Persists the user's theme preference and applies it immediately.
  Future<void> updateThemeMode(ThemeMode mode) async {
    if (!mounted) return;
    setState(() => _themeMode = mode);
    await const FlutterSecureStorage().write(
      key: AppConstants.themeModeKey,
      value: mode.name,
    );
  }

  @override
  Widget build(BuildContext context) {
    // Initialize the authentication guard to protect private routes.
    final authGuard = AuthGuard();

    // Set up the application router with the auth guard.
    final appRouter = AppRouter(authGuard: authGuard);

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
        BlocProvider<CareerInsightsBloc>(create: (_) => getIt<CareerInsightsBloc>()),
        BlocProvider<AnalyticsBloc>(create: (_) => getIt<AnalyticsBloc>()),
        BlocProvider<CoverLetterBloc>(create: (_) => getIt<CoverLetterBloc>()),
      ],
      child: MaterialApp.router(
        title: 'JobPilot AI',
        builder: (context, child) => MediaQuery(
          // Clamp large system font scaling instead of forcing 1.0 so users
          // keep some accessibility scaling without breaking dense layouts.
          data: MediaQuery.of(context).copyWith(
            textScaler: MediaQuery.textScalerOf(context).clamp(
              minScaleFactor: 0.9,
              maxScaleFactor: 1.5,
            ),
          ),
          child: child!,
        ),
        debugShowCheckedModeBanner: false,
        theme: AppTheme.lightTheme,
        darkTheme: AppTheme.darkTheme,
        themeMode: _themeMode,
        routerConfig: appRouter.router,
      ),
    );
  }
}
