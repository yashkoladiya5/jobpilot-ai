import 'package:flutter/material.dart';

class EmptyState extends StatelessWidget {
  final IconData icon;
  final String message;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;
  final IconData? actionIcon;

  /// Optional lower-emphasis action shown next to the primary action, e.g.
  /// "Not now" or "Learn more".
  final String? secondaryActionLabel;
  final VoidCallback? onSecondaryAction;
  final IconData? secondaryActionIcon;
  final bool compact;

  const EmptyState({
    super.key,
    required this.icon,
    required this.message,
    this.subtitle,
    this.actionLabel,
    this.onAction,
    this.actionIcon,
    this.secondaryActionLabel,
    this.onSecondaryAction,
    this.secondaryActionIcon,
    this.compact = false,
  });

  static EmptyState noConnection({VoidCallback? onRetry}) {
    return EmptyState(
      icon: Icons.wifi_off_rounded,
      message: 'No internet connection',
      subtitle: 'Please check your connection and try again',
      actionLabel: onRetry != null ? 'Retry' : null,
      actionIcon: onRetry != null ? Icons.refresh : null,
      onAction: onRetry,
    );
  }

  static EmptyState searchNoResults({String? query}) {
    return EmptyState(
      icon: Icons.search_off_rounded,
      message: 'No results found',
      subtitle: query != null
          ? 'We could not find anything matching "$query"'
          : 'Try refining your search keywords',
    );
  }

  static EmptyState generic({String? message}) {
    return EmptyState(
      icon: Icons.inbox_outlined,
      message: message ?? 'Nothing to see here',
      subtitle: 'Check back later for updates',
    );
  }

  static EmptyState unauthorized({VoidCallback? onLogin}) {
    return EmptyState(
      icon: Icons.lock_outline_rounded,
      message: 'Access Denied',
      subtitle: 'You need to be logged in to view this content',
      actionLabel: onLogin != null ? 'Log In' : null,
      actionIcon: onLogin != null ? Icons.login : null,
      onAction: onLogin,
    );
  }

  static EmptyState noResumes({VoidCallback? onUpload}) {
    return EmptyState(
      icon: Icons.description_outlined,
      message: 'No resumes yet',
      subtitle:
          'Upload your first resume to unlock AI-powered matching and insights',
      actionLabel: onUpload != null ? 'Upload Resume' : null,
      onAction: onUpload,
    );
  }

  static EmptyState noApplications({VoidCallback? onAdd}) {
    return EmptyState(
      icon: Icons.work_outline_rounded,
      message: 'No applications tracked',
      subtitle: 'Start tracking your job applications to see progress here',
      actionLabel: onAdd != null ? 'Add Application' : null,
      onAction: onAdd,
    );
  }

  static EmptyState noCoverLetters({VoidCallback? onCreate}) {
    return EmptyState(
      icon: Icons.mail_outline_rounded,
      message: 'No cover letters yet',
      subtitle: 'Generate a tailored cover letter for any job in seconds',
      actionLabel: onCreate != null ? 'Create Cover Letter' : null,
      onAction: onCreate,
    );
  }

  static EmptyState noInterviews({VoidCallback? onStart}) {
    return EmptyState(
      icon: Icons.record_voice_over_outlined,
      message: 'No interview sessions',
      subtitle:
          'Practice with AI-generated mock interviews for your target roles',
      actionLabel: onStart != null ? 'Start Session' : null,
      onAction: onStart,
    );
  }

  static EmptyState noAnalyses({VoidCallback? onAnalyze}) {
    return EmptyState(
      icon: Icons.insights_outlined,
      message: 'No analyses yet',
      subtitle:
          'Run an AI analysis on a resume or job description to see results here',
      actionLabel: onAnalyze != null ? 'Run Analysis' : null,
      actionIcon: onAnalyze != null ? Icons.auto_awesome : null,
      onAction: onAnalyze,
    );
  }

  static EmptyState noMatches({VoidCallback? onStart}) {
    return EmptyState(
      icon: Icons.compare_arrows_rounded,
      message: 'No matches run yet',
      subtitle:
          'Compare a resume against a job posting to see how well you fit',
      actionLabel: onStart != null ? 'Match a Resume' : null,
      onAction: onStart,
    );
  }

  static EmptyState noJobsFound({VoidCallback? onClearFilters}) {
    return EmptyState(
      icon: Icons.filter_alt_off_outlined,
      message: 'No jobs match these filters',
      subtitle: 'Try widening the status range or clearing your filters',
      actionLabel: onClearFilters != null ? 'Clear Filters' : null,
      actionIcon: onClearFilters != null ? Icons.filter_alt_off : null,
      onAction: onClearFilters,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final iconSize = compact ? 40.0 : 86.0;
    final contentPadding = compact ? 12.0 : 24.0;
    final hasPrimaryAction = actionLabel != null && onAction != null;
    final hasSecondaryAction =
        secondaryActionLabel != null && onSecondaryAction != null;
    // Scroll instead of overflowing when the state is shown inside short
    // panels such as bottom sheets or split-screen layouts.
    return Center(
      child: SingleChildScrollView(
        padding: EdgeInsets.all(contentPadding),
        child: ConstrainedBox(
          // Keep copy at a comfortable reading measure on tablets and web
          // instead of stretching across the full viewport.
          constraints: BoxConstraints(maxWidth: compact ? 360 : 440),
          child: Semantics(
            container: true,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                ExcludeSemantics(
                  child: Container(
                    padding: EdgeInsets.all(compact ? 12 : 20),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.primaryContainer.withValues(
                        alpha: 0.55,
                      ),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: theme.colorScheme.primary.withValues(
                          alpha: 0.15,
                        ),
                      ),
                    ),
                    child: Icon(
                      icon,
                      size: iconSize,
                      color: theme.colorScheme.onPrimaryContainer,
                    ),
                  ),
                ),
                SizedBox(height: compact ? 12 : 16),
                Semantics(
                  header: true,
                  liveRegion: true,
                  child: Text(
                    message,
                    textAlign: TextAlign.center,
                    style: theme.textTheme.titleMedium?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.8),
                      fontWeight: FontWeight.bold,
                      letterSpacing: -0.2,
                      fontSize: compact ? 15 : null,
                    ),
                  ),
                ),
                if (subtitle != null) ...[
                  SizedBox(height: compact ? 6 : 12),
                  Text(
                    subtitle!,
                    textAlign: TextAlign.center,
                    style:
                        (compact
                                ? theme.textTheme.bodySmall
                                : theme.textTheme.bodyMedium)
                            ?.copyWith(
                              color: theme.colorScheme.onSurface.withValues(
                                alpha: 0.6,
                              ),
                              height: 1.4,
                            ),
                  ),
                ],
                if (hasPrimaryAction || hasSecondaryAction) ...[
                  SizedBox(height: compact ? 12 : 24),
                  Wrap(
                    alignment: WrapAlignment.center,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if (hasPrimaryAction)
                        ElevatedButton.icon(
                          onPressed: onAction,
                          style: ElevatedButton.styleFrom(
                            minimumSize: const Size(0, 44),
                            padding: EdgeInsets.symmetric(
                              horizontal: compact ? 16 : 24,
                            ),
                          ),
                          icon: Icon(actionIcon ?? Icons.add, size: 20),
                          label: Text(
                            actionLabel!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      if (hasSecondaryAction)
                        if (secondaryActionIcon == null)
                          TextButton(
                            onPressed: onSecondaryAction,
                            style: TextButton.styleFrom(
                              minimumSize: const Size(0, 44),
                              padding: EdgeInsets.symmetric(
                                horizontal: compact ? 12 : 16,
                              ),
                            ),
                            child: Semantics(
                              button: true,
                              label: secondaryActionLabel!,
                              child: Text(
                                secondaryActionLabel!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          )
                        else
                          TextButton.icon(
                            onPressed: onSecondaryAction,
                            style: TextButton.styleFrom(
                              minimumSize: const Size(0, 44),
                              padding: EdgeInsets.symmetric(
                                horizontal: compact ? 12 : 16,
                              ),
                            ),
                            icon: Icon(secondaryActionIcon, size: 20),
                            label: Text(
                              secondaryActionLabel!,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
