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
  /// Trailing slashes are normalized so `/login/` still resolves as public;
  /// child routes such as `/login/reset` share their parent's public status.
  bool isPublicLocation(String location) {
    final normalized = normalizePath(location);
    if (_publicRoutes.contains(normalized)) return true;
    for (final route in _publicRoutes) {
      if (normalized.startsWith('$route/')) return true;
    }
    return false;
  }

  /// Collapses duplicate slashes and strips trailing slashes so `/login//`
  /// and `/login/` both normalize to `/login`. Only the path is normalized;
  /// callers that need the query should pass `Uri.path`.
  /// Sanitizes a post-login destination so a crafted `from` query cannot
  /// redirect the user to an external scheme, protocol-relative URL, or back
  /// into the auth/onboarding flow. Returns [fallback] when the target is not
  /// a safe same-app absolute path.
  static String safeRedirect(
    String? target, {
    String fallback = AppConstants.dashboardRoute,
  }) {
    final trimmed = target?.trim();
    if (trimmed == null || trimmed.isEmpty) return fallback;
    if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
    if (trimmed.contains('\\') || RegExp(r'[\u0000-\u001f\u007f]').hasMatch(trimmed)) {
      return fallback;
    }
    final path = normalizePath(trimmed.split(RegExp(r'[?#]')).first);
    if (path == AppConstants.loginRoute ||
        path == AppConstants.registerRoute ||
        path == AppConstants.splashRoute ||
        path == AppConstants.onboardingRoute) {
      return fallback;
    }
    return trimmed;
  }

  static String normalizePath(String location) {
    final trimmed = location.trim();
    if (trimmed.isEmpty) return '/';
    // Split on the query/fragment first so their text is not touched.
    final splitIndex = trimmed.indexOf(RegExp(r'[?#]'));
    final path = splitIndex == -1 ? trimmed : trimmed.substring(0, splitIndex);
    final collapsed = path.replaceAll(RegExp(r'/{2,}'), '/');
    if (collapsed.length > 1 && collapsed.endsWith('/')) {
      return collapsed.substring(0, collapsed.length - 1);
    }
    return collapsed.isEmpty ? '/' : collapsed;
  }

  Future<String?> guard(BuildContext context, GoRouterState state) async {
    final isAuthenticated = await _isLoggedIn();
    // Match on the path only so query parameters (e.g. /login?next=/jobs)
    // still resolve as public routes, while preserving the full URI (path and
    // query) for the post-login redirect so filters survive the round trip.
    final path = normalizePath(state.uri.path);
    final isPublicRoute = isPublicLocation(path);

    if (!isAuthenticated && !isPublicRoute) {
      // Preserve the destination so the user lands where they intended after
      // logging in instead of always being dropped on the dashboard.
      final target = state.uri.toString();
      return '${AppConstants.loginRoute}?${AppConstants.redirectFromKey}='
          '${Uri.encodeQueryComponent(target.isEmpty ? path : target)}';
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
