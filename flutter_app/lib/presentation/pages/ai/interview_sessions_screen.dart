import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_event.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class InterviewSessionsScreen extends StatefulWidget {
  const InterviewSessionsScreen({super.key});

  @override
  State<InterviewSessionsScreen> createState() =>
      _InterviewSessionsScreenState();
}

class _InterviewSessionsScreenState extends State<InterviewSessionsScreen> {
  List<InterviewSession>? _cachedSessions;

  @override
  void initState() {
    super.initState();
    context.read<InterviewBloc>().add(const LoadInterviewSessions());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Interview Prep')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showNewSessionDialog,
        tooltip: 'Start a new AI interview session',
        icon: const Icon(Icons.add),
        label: const Text('New Interview'),
      ),
      body: BlocConsumer<InterviewBloc, InterviewState>(
        listener: (context, state) {
          if (!mounted) return;
          if (state is InterviewGenerated) {
            context.push(
              AppConstants.aiInterviewSessionRoute(state.session.id),
              extra: state.session,
            );
          }
        },
        builder: (context, state) {
          return RefreshIndicator(
            onRefresh: () async {
              final bloc = context.read<InterviewBloc>();
              // Fire the reload first, then await its resulting state with a
              // timeout so the spinner cannot hang if the bloc never settles.
              bloc.add(const LoadInterviewSessions());
              try {
                await bloc.stream
                    .firstWhere(
                      (s) =>
                          s is InterviewSessionsLoaded || s is InterviewError,
                    )
                    .timeout(const Duration(seconds: 30));
              } on TimeoutException {
                return;
              }
            },
            child: switch (state) {
              InterviewInitial() =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!)
                    : const _SessionsShimmer(),
              InterviewLoading() =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!)
                    : const _SessionsShimmer(),
              InterviewSessionsLoaded(:final sessions) => _buildList(
                _cachedSessions = sessions,
              ),
              InterviewSessionLoaded() =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!)
                    : const _SessionsShimmer(),
              InterviewAnswerSubmitting() =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!)
                    : const _SessionsShimmer(),
              InterviewGenerated() =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!)
                    : const _SessionsShimmer(),
              InterviewResultLoaded() =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!)
                    : const _SessionsShimmer(),
              InterviewError(:final message) =>
                _cachedSessions != null
                    ? _buildList(_cachedSessions!, errorBanner: message)
                    : ErrorDisplay(
                        message: message,
                        onRetry: () => context.read<InterviewBloc>().add(
                          const LoadInterviewSessions(),
                        ),
                      ),
            },
          );
        },
      ),
    );
  }

  Widget _buildErrorBanner(String message) {
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      color: AppColors.error.withValues(alpha: 0.08),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            const Icon(Icons.error_outline, color: AppColors.error, size: 20),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                liveRegion: true,
                child: Text(
                  message,
                  style: Theme.of(
                    context,
                  ).textTheme.bodySmall?.copyWith(color: AppColors.error),
                ),
              ),
            ),
            TextButton.icon(
              onPressed: () => context.read<InterviewBloc>().add(
                const LoadInterviewSessions(),
              ),
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  void _showNewSessionDialog() {
    // Capture the bloc up front: the dispatch must not depend on the route
    // still being mounted when the return future settles, and the dialog owns
    // its text controllers for its whole lifetime so a teardown rebuild can
    // never hit a disposed controller.
    final interviewBloc = context.read<InterviewBloc>();
    showDialog<({String company, String role})>(
      context: context,
      builder: (_) => const _NewSessionDialog(),
    ).then((draft) {
      if (draft != null) {
        interviewBloc.add(
          GenerateInterview(draft.company, draft.role),
        );
      }
    });
  }

  Widget _buildList(List<InterviewSession> sessions, {String? errorBanner}) {
    if (sessions.isEmpty) {
      // The error banner must stay visible on the empty state too: a failed
      // generation or reload is exactly the message a first-time user needs.
      return Column(
        children: [
          if (errorBanner != null) _buildErrorBanner(errorBanner),
          Expanded(
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.symmetric(
                vertical: MediaQuery.sizeOf(context).height * 0.08,
              ),
              children: [
                EmptyState(
                  icon: Icons.record_voice_over,
                  message:
                      'No interview sessions yet.\nStart practicing for your next interview!',
                  actionLabel: 'Start Interview',
                  onAction: _showNewSessionDialog,
                ),
              ],
            ),
          ),
        ],
      );
    }

    // Show the most recent practice sessions first so the latest attempt is
    // always at the top of the list, grouped by how recently it was created.
    final ordered = [...sessions]
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    final entries = <Object>[];
    String? currentBucket;
    for (final session in ordered) {
      final bucket = _dateBucket(session.createdAt);
      if (bucket != currentBucket) {
        entries.add(bucket);
        currentBucket = bucket;
      }
      entries.add(session);
    }

    return Column(
      children: [
        if (errorBanner != null) _buildErrorBanner(errorBanner),
        Expanded(
          child: ListView.builder(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(top: 8, bottom: 88),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            itemCount: entries.length + 1,
            itemBuilder: (context, index) {
              if (index == 0) {
                return _buildReadinessSummaryBanner(sessions);
              }
              final entry = entries[index - 1];
              if (entry is String) return _buildDateHeader(entry);
              return _buildSessionCard(entry as InterviewSession);
            },
          ),
        ),
      ],
    );
  }

  String _dateBucket(DateTime date) {
    final now = DateTime.now();
    final day = DateTime(date.year, date.month, date.day);
    final today = DateTime(now.year, now.month, now.day);
    final diff = today.difference(day).inDays;
    if (diff <= 0) return 'Today';
    if (diff == 1) return 'Yesterday';
    if (diff < 7) return 'Earlier this week';
    return 'Earlier';
  }

  Widget _buildDateHeader(String label) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
      child: Semantics(
        header: true,
        child: Text(
          label.toUpperCase(),
          style: theme.textTheme.labelSmall?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
            fontWeight: FontWeight.w700,
            letterSpacing: 0.8,
          ),
        ),
      ),
    );
  }

  Widget _buildReadinessSummaryBanner(List<InterviewSession> sessions) {
    final theme = Theme.of(context);
    final completed = sessions.where((s) => s.status == 'completed').length;
    final scoredSessions = sessions.where((s) => s.score != null).toList();
    final avgScore = scoredSessions.isNotEmpty
        ? (scoredSessions.map((s) => s.score!).reduce((a, b) => a + b) /
                  scoredSessions.length)
              .round()
        : null;
    final avgScoreColor = avgScore != null
        ? AppColors.scoreColorFor(theme.brightness, avgScore.toDouble())
        : null;

    return Container(
      margin: const EdgeInsets.fromLTRB(16, 4, 16, 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 20,
            backgroundColor: AppColors.primary.withValues(alpha: 0.15),
            child: const Icon(
              Icons.psychology,
              color: AppColors.primary,
              size: 22,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Prep Overview',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                    ),
                    if (avgScore != null)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.scoreContainerFor(
                            theme.brightness,
                            avgScore.toDouble(),
                          ),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          '$avgScore% Avg',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: avgScoreColor,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  '$completed of ${sessions.length} sessions completed',
                  style: TextStyle(
                    fontSize: 11,
                    color: Theme.of(
                      context,
                    ).colorScheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSessionCard(InterviewSession session) {
    final theme = Theme.of(context);
    final statusColor = _statusColor(session.status, theme);
    final scoreColor = session.score != null
        ? AppColors.scoreColorFor(theme.brightness, session.score!)
        : theme.colorScheme.onSurface.withValues(alpha: 0.65);

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Semantics(
        button: true,
        label:
            'Interview at ${session.companyName} for ${session.role} role, '
            'status: ${_statusLabel(session.status)}'
            '${session.score != null ? ', score ${session.score!.round()} percent' : ''}',
        hint: session.status == 'completed'
            ? 'Double tap to view results'
            : 'Double tap to continue this session',
        child: InkWell(
          onTap: () {
            if (session.status == 'completed') {
              context.push(AppConstants.aiInterviewResultRoute(session.id));
            } else {
              context.push(
                AppConstants.aiInterviewSessionRoute(session.id),
                extra: session,
              );
            }
          },
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: statusColor.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    session.status == 'completed'
                        ? Icons.check_circle
                        : session.status == 'in_progress'
                        ? Icons.play_circle
                        : Icons.schedule,
                    color: statusColor,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        session.companyName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        session.role,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Icon(
                            Icons.question_answer,
                            size: 14,
                            color: Theme.of(
                              context,
                            ).colorScheme.onSurface.withValues(alpha: 0.65),
                          ),
                          const SizedBox(width: 4),
                          Text(
                            '${session.answeredQuestions}/${session.totalQuestions} answered',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: Theme.of(
                                context,
                              ).colorScheme.onSurface.withValues(alpha: 0.65),
                            ),
                          ),
                          if (session.score != null) ...[
                            const SizedBox(width: 12),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 6,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: AppColors.scoreContainerFor(
                                  theme.brightness,
                                  session.score!,
                                ),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                '${session.score!.round()}%',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  fontWeight: FontWeight.w600,
                                  color: scoreColor,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    _buildStatusBadge(session.status, theme),
                    const SizedBox(height: 4),
                    Text(
                      DateFormat('MMM d, yyyy').format(session.createdAt),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: Theme.of(
                          context,
                        ).colorScheme.onSurface.withValues(alpha: 0.65),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Color _statusColor(String status, ThemeData theme) {
    final isDark = theme.brightness == Brightness.dark;
    switch (status) {
      case 'completed':
        return isDark ? AppColors.darkSuccess : AppColors.successStrong;
      case 'in_progress':
        return theme.colorScheme.primary;
      default:
        return isDark ? AppColors.darkWarning : AppColors.warningStrong;
    }
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'completed':
        return 'Completed';
      case 'in_progress':
        return 'In Progress';
      default:
        return 'Pending';
    }
  }

  Widget _buildStatusBadge(String status, ThemeData theme) {
    final color = _statusColor(status, theme);
    final label = _statusLabel(status);
    final icon = switch (status) {
      'completed' => Icons.check,
      'in_progress' => Icons.trending_up,
      _ => Icons.schedule,
    };

    return Semantics(
      label: 'Status: $label',
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 12, color: color),
            const SizedBox(width: 4),
            Text(
              label,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SessionsShimmer extends StatelessWidget {
  const _SessionsShimmer();

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.symmetric(vertical: 8),
      children: List.generate(
        4,
        (_) => const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: ShimmerPlaceholder(width: double.infinity, height: 96),
        ),
      ),
    );
  }
}

/// Collects the company and role for a new interview session. The text
/// controllers live in this state so they stay alive for the whole route
/// teardown; disposing them when the return future settles would let a
/// teardown rebuild hit an already-disposed controller.
class _NewSessionDialog extends StatefulWidget {
  const _NewSessionDialog();

  @override
  State<_NewSessionDialog> createState() => _NewSessionDialogState();
}

class _NewSessionDialogState extends State<_NewSessionDialog> {
  final TextEditingController _companyController = TextEditingController();
  final TextEditingController _roleController = TextEditingController();

  @override
  void dispose() {
    _companyController.dispose();
    _roleController.dispose();
    super.dispose();
  }

  void _generate() {
    final company = _companyController.text.trim();
    final role = _roleController.text.trim();
    Navigator.of(context).pop(
      company.isNotEmpty && role.isNotEmpty
          ? (company: company, role: role)
          : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('New Interview Session'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextField(
            controller: _companyController,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(
              labelText: 'Company Name',
              prefixIcon: Icon(Icons.business),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _roleController,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(
              labelText: 'Role',
              prefixIcon: Icon(Icons.work),
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: _generate,
          child: const Text('Generate'),
        ),
      ],
    );
  }
}
