import 'dart:async';
import 'dart:developer' as developer;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:jobpilot_ai/app.dart';
import 'package:jobpilot_ai/core/di/injection.dart';
import 'package:jobpilot_ai/presentation/bloc/app_bloc_observer.dart';

/// The main entry point for the JobPilot AI Flutter application.
/// Initializes bindings, dependency injection, and bloc observers.
void main() async {
  // Ensure plugin services are initialized prior to configuring dependencies.
  WidgetsFlutterBinding.ensureInitialized();

  // Set preferred orientations
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
    DeviceOrientation.portraitDown,
  ]);

  // Transparent status bar on both brightnesses; the navigation bar follows
  // the theme so dark mode does not show a jarring white strip.
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  // Follow the platform brightness until MaterialApp takes over with the
  // in-app theme, so the first frame never shows unreadable icons.
  final platformIsDark =
      WidgetsBinding.instance.platformDispatcher.platformBrightness ==
          Brightness.dark;
  SystemChrome.setSystemUIOverlayStyle(
    SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      statusBarIconBrightness:
          platformIsDark ? Brightness.light : Brightness.dark,
      systemNavigationBarColor: Colors.transparent,
      systemNavigationBarIconBrightness:
          platformIsDark ? Brightness.light : Brightness.dark,
      systemNavigationBarContrastEnforced: false,
    ),
  );

  // Report framework and async errors to the console in debug builds instead
  // of them being silently swallowed by the zone.
  FlutterError.onError = (details) {
    FlutterError.presentError(details);
    developer.log(
      'FlutterError: ${details.exceptionAsString()}',
      name: 'JobPilot',
      error: details.exception,
      stackTrace: details.stack,
    );
  };

  runZonedGuarded(() {
    try {
      // Setup the dependency injection container.
      configureDependencies();

      // Initialize the global Bloc observer for state change logging.
      Bloc.observer = AppBlocObserver();

      runApp(const JobPilotApp());
    } catch (error, stack) {
      developer.log(
        'Startup failed: $error',
        name: 'JobPilot',
        error: error,
        stackTrace: stack,
      );
      // Never leave the user on a blank screen when wiring fails.
      runApp(const _StartupErrorApp());
    }
  }, (error, stack) {
    developer.log(
      'Uncaught async error: $error',
      name: 'JobPilot',
      error: error,
      stackTrace: stack,
    );
  });
}

/// Minimal fallback shown when dependency initialization throws before the
/// real app can start.
class _StartupErrorApp extends StatelessWidget {
  const _StartupErrorApp();

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.error_outline, size: 56),
                const SizedBox(height: 16),
                const Text(
                  'JobPilot could not start',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 8),
                Text(
                  'Please restart the app. If the problem persists, '
                  'reinstall the latest version.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurface
                        .withValues(alpha: 0.6),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
