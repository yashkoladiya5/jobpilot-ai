import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_event.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';
import 'package:shimmer/shimmer.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  final _storage = const FlutterSecureStorage();
  late final AnimationController _animController;
  late final Animation<double> _fadeAnimation;
  DateTime? _startedAt;
  bool _navigated = false;
  Timer? _authTimeout;

  /// Minimum time the branded splash stays visible so it does not flash.
  static const _minSplashDuration = Duration(milliseconds: 700);

  /// Upper bound on the session check: a hanging secure-storage or token
  /// refresh must not trap the user on the splash screen forever.
  static const _authCheckTimeout = Duration(seconds: 10);

  @override
  void initState() {
    super.initState();
    _startedAt = DateTime.now();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 800),
    );
    _fadeAnimation = CurvedAnimation(
      parent: _animController,
      curve: Curves.easeIn,
    );
    _animController.forward();
    context.read<AuthBloc>().add(const CheckAuthStatus());
    _authTimeout = Timer(_authCheckTimeout, () {
      if (_navigated || !mounted) return;
      // The auth check never resolved; treat the session as unauthenticated
      // and route onward instead of showing the splash indefinitely.
      unawaited(_handleUnauthenticated());
    });
  }

  @override
  void dispose() {
    _authTimeout?.cancel();
    _animController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    return BlocListener<AuthBloc, AuthState>(
      listener: (context, state) async {
        state.whenOrNull(
          authenticated: (user, isExpiring) =>
              _navigateAfterMinimumDelay(AppConstants.dashboardRoute),
          unauthenticated: (_) => _handleUnauthenticated(),
          authError: (_) => _handleUnauthenticated(),
        );
      },
      child: Scaffold(
        body: Semantics(
          container: true,
          label: '${AppConstants.appName} is starting',
      child: Center(
          child: FadeTransition(
            opacity: reduceMotion
                ? const AlwaysStoppedAnimation<double>(1)
                : _fadeAnimation,
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Builder(
                  builder: (context) {
                    final logo = Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.work_history_rounded,
                          size: 84,
                          color: theme.colorScheme.primary,
                          semanticLabel: 'JobPilot AI logo',
                        ),
                        const SizedBox(height: 20),
                        Text(
                          AppConstants.appName,
                          style: Theme.of(context).textTheme.headlineMedium
                              ?.copyWith(
                                fontWeight: FontWeight.bold,
                                color: theme.colorScheme.primary,
                              ),
                        ),
                      ],
                    );
                    if (reduceMotion) return logo;
                    return Shimmer.fromColors(
                      baseColor: theme.colorScheme.primary.withValues(alpha: 0.3),
                      highlightColor: theme.colorScheme.primary,
                      child: logo,
                    );
                  },
                ),
                const SizedBox(height: 12),
                Text(
                  'Track. Analyze. Land the offer.',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                  ),
                ),
                const SizedBox(height: 36),
                Semantics(
                  label: 'Checking your session',
                  liveRegion: true,
                  child: SizedBox(
                    width: 32,
                    height: 32,
                    child: CircularProgressIndicator(
                      strokeWidth: 3,
                      color: theme.colorScheme.primary,
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'Securing your session…',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.5),
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textScaler: TextScaler.noScaling,
                ),
              ],
            ),
          ),
        ),
        ),
      ),
    );
  }

  Future<void> _navigateAfterMinimumDelay(String destination) async {
    // Auth state can resolve more than once (e.g. token refresh while the
    // splash is still visible); only the first navigation should win.
    if (_navigated) return;
    _navigated = true;
    _authTimeout?.cancel();
    final startedAt = _startedAt;
    if (startedAt != null) {
      final elapsed = DateTime.now().difference(startedAt);
      final remaining = _minSplashDuration - elapsed;
      if (remaining > Duration.zero) {
        await Future<void>.delayed(remaining);
      }
    }
    if (mounted) context.go(destination);
  }

  Future<void> _handleUnauthenticated() async {
    String? onboardingDone;
    try {
      onboardingDone = await _storage.read(key: AppConstants.onboardingDoneKey);
    } catch (_) {
      // Storage failures must not trap the user on the splash screen.
      onboardingDone = null;
    }
    if (!mounted) return;
    final destination = onboardingDone == null
        ? AppConstants.onboardingRoute
        : AppConstants.loginRoute;
    await _navigateAfterMinimumDelay(destination);
  }
}
