import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

class AuthGuard {
  final FlutterSecureStorage _storage;

  AuthGuard({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  final Set<String> _publicRoutes = {
    '/onboarding',
    AppConstants.splashRoute,
    AppConstants.loginRoute,
    AppConstants.registerRoute,
  };

  Future<String?> guard(BuildContext context, GoRouterState state) async {
    final location = state.uri.toString();
    final isAuthenticated = await _isLoggedIn();
    // Match on the path only so query parameters (e.g. /login?next=/jobs)
    // still resolve as public routes.
    final path = state.matchedLocation;
    final isPublicRoute = _publicRoutes.contains(path);

    if (!isAuthenticated && !isPublicRoute) {
      return AppConstants.loginRoute;
    }

    if (isAuthenticated && isPublicRoute && path != AppConstants.splashRoute) {
      return AppConstants.dashboardRoute;
    }

    return null;
  }

  Future<bool> _isLoggedIn() async {
    try {
      final token = await _storage.read(key: AppConstants.authTokenKey);
      return token != null && token.isNotEmpty;
    } catch (_) {
      return false;
    }
  }
}
