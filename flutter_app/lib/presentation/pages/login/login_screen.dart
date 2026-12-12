import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_event.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_state.dart';
import 'package:jobpilot_ai/presentation/widgets/auth_text_field.dart';

class LoginScreen extends StatefulWidget {
  /// Internal location to return to after a successful sign-in, populated by
  /// the auth guard when an unauthenticated user opens a deep link.
  final String? redirectTo;

  const LoginScreen({super.key, this.redirectTo});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _passwordFocus = FocusNode();
  bool _obscurePassword = true;
  // Local guard so a fast double tap cannot dispatch two login requests
  // before the bloc has a chance to emit its loading state.
  bool _isSubmitting = false;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  void _onSubmit() {
    if (_isSubmitting) return;
    FocusScope.of(context).unfocus();
    if (_formKey.currentState?.validate() ?? false) {
      _isSubmitting = true;
      context.read<AuthBloc>().add(
        LoginSubmitted(
          email: _emailController.text.trim(),
          password: _passwordController.text,
        ),
      );
    }
  }

  /// Only accept same-app absolute paths so a crafted `from` query cannot
  /// redirect the user to an external scheme or protocol-relative URL.
  String get _destination {
    final target = widget.redirectTo?.trim();
    if (target == null || target.isEmpty) return AppConstants.dashboardRoute;
    if (!target.startsWith('/') || target.startsWith('//')) {
      return AppConstants.dashboardRoute;
    }
    if (target == AppConstants.loginRoute ||
        target.startsWith('${AppConstants.loginRoute}?')) {
      return AppConstants.dashboardRoute;
    }
    return target;
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.of(context).size;

    final theme = Theme.of(context);
    final onSurface = theme.colorScheme.onSurface;

    return Scaffold(
      body: BlocConsumer<AuthBloc, AuthState>(
        listener: (context, state) {
          state.whenOrNull(
            authenticated: (_, _) {
              // Let the platform password manager persist the credentials
              // now that the sign-in was accepted.
              TextInput.finishAutofillContext();
              context.go(_destination);
            },
            authError: (message) {
              if (mounted) setState(() => _isSubmitting = false);
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text(message),
                  backgroundColor: Theme.of(context).colorScheme.error,
                  behavior: SnackBarBehavior.floating,
                ),
              );
            },
            // A state reset (for example after a silent token failure) must
            // re-enable the button; otherwise the form stays disabled even
            // though no request is in flight.
            unauthenticated: (_) {
              if (mounted && _isSubmitting) {
                setState(() => _isSubmitting = false);
              }
            },
          );
        },
        builder: (context, state) {
          final isLoading = state is AuthLoading;

          return SafeArea(
            child: Center(
              child: SingleChildScrollView(
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 20,
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      SizedBox(height: size.height * 0.08),
                      Icon(
                        Icons.work_history_rounded,
                        size: 68,
                        color: theme.colorScheme.primary,
                        semanticLabel: '${AppConstants.appName} logo',
                      ),
                      const SizedBox(height: 12),
                      Text(
                        AppConstants.appName,
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.bold,
                          color: theme.colorScheme.primary,
                          letterSpacing: -0.5,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        'Welcome back! Please sign in to continue managing your career journey.',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: onSurface.withValues(alpha: 0.65),
                          height: 1.4,
                        ),
                      ),
                      SizedBox(height: size.height * 0.04),
                      AutofillGroup(
                        child: Form(
                          key: _formKey,
                          child: Column(
                            children: [
                              AuthTextField(
                                controller: _emailController,
                                label: 'Email',
                                hint: 'Enter your email',
                                prefixIcon: Icons.email_outlined,
                                keyboardType: TextInputType.emailAddress,
                                textInputAction: TextInputAction.next,
                                autofillHints: const [AutofillHints.email],
                                onSubmitted: (_) =>
                                    _passwordFocus.requestFocus(),
                                validator: Validators.email,
                              ),
                              const SizedBox(height: 16),
                              AuthTextField(
                                controller: _passwordController,
                                label: 'Password',
                                hint: 'Enter your password',
                                prefixIcon: Icons.lock_outlined,
                                obscureText: _obscurePassword,
                                focusNode: _passwordFocus,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _onSubmit(),
                                autofillHints: const [AutofillHints.password],
                                enableSuggestions: false,
                                autocorrect: false,
                                suffixIcon: IconButton(
                                  icon: Icon(
                                    _obscurePassword
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                    color: onSurface.withValues(alpha: 0.55),
                                  ),
                                  tooltip: _obscurePassword
                                      ? 'Show password'
                                      : 'Hide password',
                                  onPressed: () => setState(
                                    () => _obscurePassword = !_obscurePassword,
                                  ),
                                ),
                                validator: (value) {
                                  if (value == null || value.trim().isEmpty) {
                                    return 'Password is required';
                                  }
                                  return null;
                                },
                              ),
                              const SizedBox(height: 24),
                              SizedBox(
                                width: double.infinity,
                                height: 48,
                                child: ElevatedButton(
                                  onPressed: isLoading ? null : _onSubmit,
                                  child: isLoading
                                      ? const SizedBox(
                                          height: 20,
                                          width: 20,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                            semanticsLabel: 'Signing in',
                                          ),
                                        )
                                      : const Text('Sign In'),
                                ),
                              ),
                              if (!isLoading && !_isSubmitting) ...[
                                const SizedBox(height: 8),
                                Semantics(
                                  liveRegion: true,
                                  child: Text(
                                    'Enter your email and password to continue.',
                                    textAlign: TextAlign.center,
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: onSurface.withValues(alpha: 0.5),
                                    ),
                                  ),
                                ),
                              ],
                              const SizedBox(height: 16),
                              TextButton(
                                onPressed: isLoading
                                    ? null
                                    : () => context.go(
                                        AppConstants.registerRoute,
                                      ),
                                child: const Text(
                                  "Don't have an account? Register",
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
