import 'package:freezed_annotation/freezed_annotation.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';

part 'auth_state.freezed.dart';

/// Represents the various states of user authentication within the application.
@freezed
class AuthState with _$AuthState {
  const factory AuthState.authInitial() = AuthInitial;

  const factory AuthState.authLoading() = AuthLoading;

  /// The user has successfully authenticated and their profile data is available.
  const factory AuthState.authenticated({
    required User user,
    @Default(false) bool isSessionExpiringSoon,
  }) = Authenticated;
  
  /// The user is partially authenticated (e.g. requires email verification or 2FA).
  const factory AuthState.partiallyAuthenticated({
    required User user,
    required String pendingAction,
  }) = PartiallyAuthenticated;

  const factory AuthState.unauthenticated({String? message}) = Unauthenticated;

  const factory AuthState.authError({required String message}) = AuthError;
}

/// Read-only helpers so screens avoid repeated `is` checks and casts.
extension AuthStateX on AuthState {
  bool get isAuthenticated => this is Authenticated;

  bool get isBusy => this is AuthLoading;

  User? get userOrNull {
    final state = this;
    if (state is Authenticated) return state.user;
    if (state is PartiallyAuthenticated) return state.user;
    return null;
  }

  String? get errorMessage {
    final state = this;
    if (state is AuthError) {
      final trimmed = state.message.trim();
      return trimmed.isEmpty ? 'Authentication failed.' : trimmed;
    }
    return null;
  }
}
