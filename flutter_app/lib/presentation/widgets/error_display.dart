import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';

class ErrorDisplay extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;
  final IconData icon;
  final String? title;
  final String? actionLabel;

  /// Icon shown on the primary action; defaults to a retry refresh icon.
  final IconData? actionIcon;
  final String? secondaryActionLabel;

  /// Icon shown on the secondary action; text-only when null.
  final IconData? secondaryActionIcon;
  final VoidCallback? onSecondaryAction;
  final bool compact;

  const ErrorDisplay({
    super.key,
    required this.message,
    this.onRetry,
    this.icon = Icons.error_outline,
    this.title,
    this.actionLabel,
    this.actionIcon,
    this.secondaryActionLabel,
    this.secondaryActionIcon,
    this.onSecondaryAction,
    this.compact = false,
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
      actionIcon: Icons.login,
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
      actionIcon: Icons.arrow_back,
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
    final isDark = theme.brightness == Brightness.dark;
    final accent = isDark ? AppColors.errorLight : theme.colorScheme.error;
    final containerColor = isDark
        ? AppColors.darkErrorContainer.withValues(alpha: 0.7)
        : AppColors.errorContainer.withValues(alpha: 0.6);
    final iconSize = compact ? 40.0 : 64.0;
    final padding = compact ? 16.0 : 24.0;
    final hasSecondary =
        secondaryActionLabel != null && onSecondaryAction != null;
    // Panels can render inside constrained spaces (sheets, split screen), so
    // allow the card to scroll rather than clipping the retry action.
    return Center(
      child: SingleChildScrollView(
        padding: EdgeInsets.all(compact ? 16 : 24),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 420),
          padding: EdgeInsets.all(padding),
          decoration: BoxDecoration(
            color: containerColor,
            borderRadius: BorderRadius.circular(compact ? 12 : 16),
            border: Border.all(
              color: accent.withValues(alpha: isDark ? 0.4 : 0.25),
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              ExcludeSemantics(
                child: Icon(icon, size: iconSize, color: accent),
              ),
              SizedBox(height: compact ? 10 : 16),
              Semantics(
                container: true,
                liveRegion: true,
                label: [
                  ?title,
                  message,
                ].join('. '),
                excludeSemantics: true,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (title != null)
                      Text(
                        title!,
                        textAlign: TextAlign.center,
                        style:
                            (compact
                                    ? theme.textTheme.titleSmall
                                    : theme.textTheme.titleMedium)
                                ?.copyWith(
                                  color: accent,
                                  fontWeight: FontWeight.w600,
                                ),
                      ),
                    if (title != null) SizedBox(height: compact ? 6 : 8),
                    Text(
                      message,
                      textAlign: TextAlign.center,
                      style:
                          (compact
                                  ? theme.textTheme.bodySmall
                                  : theme.textTheme.bodyMedium)
                              ?.copyWith(
                                color: theme.colorScheme.onSurface.withValues(
                                  alpha: isDark ? 0.85 : 0.75,
                                ),
                                height: 1.4,
                              ),
                    ),
                  ],
                ),
              ),
              if (onRetry != null || hasSecondary) ...[
                SizedBox(height: compact ? 16 : 24),
                Wrap(
                  alignment: WrapAlignment.center,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: 12,
                  runSpacing: 8,
                  children: [
                    if (onRetry != null)
                      ElevatedButton.icon(
                        onPressed: onRetry,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: accent,
                          foregroundColor: isDark
                              ? AppColors.darkBackground
                              : theme.colorScheme.onError,
                          minimumSize: const Size(0, 48),
                          padding: const EdgeInsets.symmetric(horizontal: 20),
                        ),
                        icon: Icon(actionIcon ?? Icons.refresh, size: 18),
                        label: Text(actionLabel ?? 'Try Again'),
                      ),
                    if (hasSecondary)
                      if (secondaryActionIcon == null)
                        TextButton(
                          onPressed: onSecondaryAction,
                          style: TextButton.styleFrom(
                            foregroundColor: accent,
                            minimumSize: const Size(0, 48),
                          ),
                          child: Text(secondaryActionLabel!),
                        )
                      else
                        TextButton.icon(
                          onPressed: onSecondaryAction,
                          style: TextButton.styleFrom(
                            foregroundColor: accent,
                            minimumSize: const Size(0, 48),
                          ),
                          icon: Icon(secondaryActionIcon!, size: 18),
                          label: Text(secondaryActionLabel!),
                        ),
                  ],
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
