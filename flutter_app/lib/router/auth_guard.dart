import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

class AuthGuard {
  final FlutterSecureStorage _storage;

  AuthGuard({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  static const Set<String> _publicRoutes = {
    AppConstants.onboardingRoute,
    AppConstants.splashRoute,
    AppConstants.loginRoute,
    AppConstants.registerRoute,
  };

  /// Whether [location] can be accessed without an authenticated session.
  /// Trailing slashes are normalized so `/login/` still resolves as public.
  bool isPublicLocation(String location) {
    final normalized = location.length > 1 && location.endsWith('/')
        ? location.substring(0, location.length - 1)
        : location;
    return _publicRoutes.contains(normalized);
  }

  Future<String?> guard(BuildContext context, GoRouterState state) async {
    final isAuthenticated = await _isLoggedIn();
    // Match on the path only so query parameters (e.g. /login?next=/jobs)
    // still resolve as public routes, while preserving the full URI (path and
    // query) for the post-login redirect so filters survive the round trip.
    final path = state.uri.path.isEmpty ? '/' : state.uri.path;
    final isPublicRoute = isPublicLocation(path);

    if (!isAuthenticated && !isPublicRoute) {
      // Preserve the destination so the user lands where they intended after
      // logging in instead of always being dropped on the dashboard.
      return '${AppConstants.loginRoute}?${AppConstants.redirectFromKey}='
          '${Uri.encodeQueryComponent(state.uri.toString())}';
    }

    if (isAuthenticated && isPublicRoute && path != AppConstants.splashRoute) {
      return AppConstants.dashboardRoute;
    }

    return null;
  }

  Future<bool> _isLoggedIn() async {
    try {
      final token = await _storage.read(key: AppConstants.authTokenKey);
      return token != null && token.trim().isNotEmpty;
    } catch (_) {
      return false;
    }
  }
}
