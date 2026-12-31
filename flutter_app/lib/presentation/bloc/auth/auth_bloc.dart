import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/auth/login_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/logout_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/auth/register_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_event.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';

/// The [AuthBloc] manages the authentication state for the entire application.
/// It orchestrates login, registration, logout, and checking current auth status.
@injectable
class AuthBloc extends Bloc<AuthEvent, AuthState> {
  static final RegExp _emailPattern = RegExp(
    r'^[^\s@]+@[^\s@]+\.[^\s@]+$',
  );

  final LoginUseCase _loginUseCase;
  final RegisterUseCase _registerUseCase;
  final LogoutUseCase _logoutUseCase;

  AuthBloc(
    this._loginUseCase,
    this._registerUseCase,
    this._logoutUseCase,
  ) : super(const AuthInitial()) {
    on<LoginSubmitted>(_onLoginSubmitted);
    on<RegisterSubmitted>(_onRegisterSubmitted);
    on<CheckAuthStatus>(_onCheckAuthStatus);
    on<LogoutRequested>(_onLogoutRequested);
  }

  Future<void> _onLoginSubmitted(
    LoginSubmitted event,
    Emitter<AuthState> emit,
  ) async {
    if (state is AuthLoading) return; // Ignore double taps while in flight.
    final email = event.email.trim().toLowerCase();
    if (email.isEmpty || event.password.isEmpty) {
      emit(const AuthError(message: 'Email and password are required'));
      return;
    }
    if (email.length > 254 || event.password.length > 128) {
      emit(const AuthError(message: 'Email or password is too long'));
      return;
    }
    if (!_emailPattern.hasMatch(email)) {
      emit(const AuthError(message: 'Please enter a valid email address'));
      return;
    }
    emit(const AuthLoading());
    final result = await _loginUseCase(email, event.password);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AuthError(message: failure.userMessage)),
      (user) => emit(Authenticated(user: user)),
    );
  }

  Future<void> _onRegisterSubmitted(
    RegisterSubmitted event,
    Emitter<AuthState> emit,
  ) async {
    if (state is AuthLoading) return; // Ignore double taps while in flight.
    final email = event.email.trim().toLowerCase();
    final name = event.name.trim();
    if (email.isEmpty || event.password.isEmpty || name.isEmpty) {
      emit(const AuthError(message: 'All fields are required to register'));
      return;
    }
    final nameLength = name.runes.length;
    if (nameLength < 2) {
      emit(const AuthError(message: 'Name must be at least 2 characters'));
      return;
    }
    if (nameLength > 80 || email.length > 254 || event.password.length > 128) {
      emit(const AuthError(message: 'One or more fields are too long'));
      return;
    }
    if (!_emailPattern.hasMatch(email)) {
      emit(const AuthError(message: 'Please enter a valid email address'));
      return;
    }
    emit(const AuthLoading());
    final result =
        await _registerUseCase(email, event.password, name);
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(AuthError(message: failure.userMessage)),
      (user) => emit(Authenticated(user: user)),
    );
  }

  Future<void> _onCheckAuthStatus(
    CheckAuthStatus event,
    Emitter<AuthState> emit,
  ) async {
    // A refresh dispatched while one is already running would interleave two
    // AuthLoading cycles and race the persisted-session read.
    if (state is AuthLoading) return;
    emit(const AuthLoading());
    try {
      final isAuth = await _loginUseCase.repository.isAuthenticated();
      if (emit.isDone) return;
      if (isAuth) {
        final result = await _loginUseCase.repository.getMe();
        if (emit.isDone) return;
        result.fold(
          (failure) => emit(const Unauthenticated()),
          (user) => emit(Authenticated(user: user)),
        );
      } else {
        emit(const Unauthenticated());
      }
    } catch (_) {
      emit(const Unauthenticated());
    }
  }

  Future<void> _onLogoutRequested(
    LogoutRequested event,
    Emitter<AuthState> emit,
  ) async {
    if (state is AuthLoading) return;
    final previous = state;
    emit(const AuthLoading());
    final result = await _logoutUseCase();
    if (emit.isDone) return;
    result.fold(
      // A failed logout leaves the session intact; restoring the previous
      // signed-in state keeps the UI truthful instead of showing a signed-out
      // screen the user never reached.
      (failure) => emit(
        previous is Authenticated
            ? previous
            : AuthError(message: failure.userMessage),
      ),
      (_) => emit(const Unauthenticated()),
    );
  }

  /// True when a user session is active.
  bool get isAuthenticated => state is Authenticated;

  /// True while an auth request is in flight.
  bool get isBusy => state is AuthLoading;

  /// Re-checks the persisted session, e.g. after returning to the app.
  Future<void> refreshSession() async => add(const CheckAuthStatus());
}
