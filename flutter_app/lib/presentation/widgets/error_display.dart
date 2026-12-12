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
      message:
          'We could not reach the server. Check your network and try again.',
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

  factory ErrorDisplay.serverError({VoidCallback? onRetry}) {
    return ErrorDisplay(
      icon: Icons.dns_outlined,
      title: 'Server error',
      message: 'Something went wrong on our end. Please try again shortly.',
      onRetry: onRetry,
    );
  }

  factory ErrorDisplay.notFound({String? subject, VoidCallback? onBack}) {
    return ErrorDisplay(
      icon: Icons.search_off_rounded,
      title: subject != null ? '$subject not found' : 'Not found',
      message: 'The item you are looking for may have been removed.',
      actionLabel: onBack != null ? 'Go Back' : null,
      onRetry: onBack,
    );
  }

  factory ErrorDisplay.timeout({VoidCallback? onRetry}) {
    return ErrorDisplay(
      icon: Icons.hourglass_empty_outlined,
      title: 'Request timed out',
      message: 'The server took too long to respond. Please try again.',
      onRetry: onRetry,
    );
  }

  factory ErrorDisplay.aiUnavailable({VoidCallback? onRetry}) {
    return ErrorDisplay(
      icon: Icons.auto_awesome_outlined,
      title: 'AI is taking a break',
      message:
          'The AI service could not finish this request. Please retry in a moment.',
      onRetry: onRetry,
    );
  }

  factory ErrorDisplay.rateLimited({VoidCallback? onRetry}) {
    return ErrorDisplay(
      icon: Icons.schedule_outlined,
      title: 'Too many requests',
      message:
          'You are moving fast! Wait a moment before trying this action again.',
      actionLabel: onRetry != null ? 'Retry' : null,
      onRetry: onRetry,
    );
  }

  factory ErrorDisplay.validation({
    String? message,
    String? secondaryActionLabel,
    VoidCallback? onSecondaryAction,
  }) {
    return ErrorDisplay(
      icon: Icons.rule_outlined,
      title: 'Check your input',
      message: (message?.trim().isNotEmpty ?? false)
          ? message!.trim()
          : 'Some of the details look off. Review the highlighted fields.',
      secondaryActionLabel: secondaryActionLabel,
      onSecondaryAction: onSecondaryAction,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // Panels can render inside constrained spaces (sheets, split screen), so
    // allow the card to scroll rather than clipping the retry action.
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 420),
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: theme.colorScheme.error.withValues(alpha: 0.05),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: theme.colorScheme.error.withValues(alpha: 0.2),
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize
                .min, // Keep column size minimal inside the container
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              ExcludeSemantics(
                child: Icon(icon, size: 68, color: theme.colorScheme.error),
              ),
              const SizedBox(height: 16),
              Semantics(
                container: true,
                liveRegion: true,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (title != null)
                      Text(
                        title!,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: theme.colorScheme.error,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    if (title != null) const SizedBox(height: 8),
                    Text(
                      message,
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(
                          alpha: 0.75,
                        ),
                        height: 1.4,
                      ),
                    ),
                  ],
                ),
              ),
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
              ],
              if (secondaryActionLabel != null &&
                  onSecondaryAction != null) ...[
                SizedBox(height: onRetry != null ? 8 : 12),
                TextButton(
                  onPressed: onSecondaryAction,
                  child: Text(secondaryActionLabel!),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
