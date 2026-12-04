import 'package:flutter/material.dart';

class ErrorDisplay extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;
  final IconData icon;
  final String? title;
  final String? actionLabel;
  final String? secondaryActionLabel;
  final VoidCallback? onSecondaryAction;

  const ErrorDisplay({
    super.key,
    required this.message,
    this.onRetry,
    this.icon = Icons.error_outline,
    this.title,
    this.actionLabel,
    this.secondaryActionLabel,
    this.onSecondaryAction,
  });

  factory ErrorDisplay.offline({VoidCallback? onRetry}) {
    return ErrorDisplay(
      icon: Icons.cloud_off_outlined,
      title: 'Connection problem',
      message: 'We could not reach the server. Check your network and try again.',
      onRetry: onRetry,
    );
  }

  factory ErrorDisplay.unauthorized({VoidCallback? onLogin}) {
    return ErrorDisplay(
      icon: Icons.lock_clock_outlined,
      title: 'Session expired',
      message: 'Please log in again to continue.',
      actionLabel: onLogin != null ? 'Log In' : null,
      onRetry: onLogin,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: theme.colorScheme.error.withValues(alpha: 0.05),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: theme.colorScheme.error.withValues(alpha: 0.2),
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min, // Keep column size minimal inside the container
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                icon,
                size: 68,
                color: theme.colorScheme.error,
              ),
              const SizedBox(height: 16),
              Semantics(
                liveRegion: true,
                child: Text(
                  title ?? message,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyLarge?.copyWith(
                        color: theme.colorScheme.error,
                        fontWeight: FontWeight.w500,
                      ),
                ),
              ),
              if (title != null) ...[
                const SizedBox(height: 8),
                Text(
                  message,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.7),
                    height: 1.4,
                  ),
                ),
              ],
              if (onRetry != null) ...[
                const SizedBox(height: 24),
                ElevatedButton.icon(
                  onPressed: onRetry,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: theme.colorScheme.error,
                    foregroundColor: theme.colorScheme.onError,
                  ),
                  icon: const Icon(Icons.refresh),
                  label: Text(actionLabel ?? 'Try Again'),
                ),
                if (secondaryActionLabel != null && onSecondaryAction != null) ...[
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: onSecondaryAction,
                    child: Text(secondaryActionLabel!),
                  ),
                ],
              ],
            ],
          ),
        ),
      ),
    );
  }
}
