import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';
import 'package:url_launcher/url_launcher.dart';

class JobDetailScreen extends StatefulWidget {
  final String jobId;

  const JobDetailScreen({super.key, required this.jobId});

  @override
  State<JobDetailScreen> createState() => _JobDetailScreenState();
}

class _JobDetailScreenState extends State<JobDetailScreen> {
  JobApplication? _lastLoadedJob;

  @override
  void initState() {
    super.initState();
    context.read<JobBloc>().add(LoadJobDetail(widget.jobId));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Job Details'),
        actions: [
          IconButton(
            icon: const Icon(Icons.content_copy_outlined),
            tooltip: 'Copy summary',
            onPressed: () => _copySummary(context),
          ),
          IconButton(
            icon: const Icon(Icons.link),
            tooltip: 'Copy job link',
            onPressed: () => _copyJobLink(context),
          ),
          IconButton(
            icon: const Icon(Icons.edit_outlined),
            tooltip: 'Edit job',
            onPressed: () {
              final state = context.read<JobBloc>().state;
              final job = state is JobDetailLoaded ? state.job : _lastLoadedJob;
              if (job != null) {
                context.push(
                  '${AppConstants.jobsRoute}/${job.id}/edit',
                  extra: job,
                );
              }
            },
          ),
          IconButton(
            icon: const Icon(Icons.delete_outline),
            tooltip: 'Delete job',
            onPressed: () => _confirmDelete(context),
          ),
        ],
      ),
      body: BlocConsumer<JobBloc, JobState>(
        listener: (context, state) {
          if (state is! JobOperationSuccess) return;
          if (!context.mounted) return;
          final isDelete = state.message.toLowerCase().contains('deleted');
          final messenger = ScaffoldMessenger.of(context);
          messenger
            ..hideCurrentSnackBar()
            ..showSnackBar(SnackBar(content: Text(state.message)));
          if (isDelete) {
            context.pop();
          } else {
            context.read<JobBloc>().add(LoadJobDetail(widget.jobId));
          }
        },
        builder: (context, state) {
          if (state is JobDetailLoaded) {
            _lastLoadedJob = state.job;
            return _buildDetailContent(context, state.job);
          }

          if (state is JobLoading && _lastLoadedJob != null) {
            return _buildDetailContent(context, _lastLoadedJob!);
          }

          return switch (state) {
            JobInitial() => const Center(child: CircularProgressIndicator()),
            JobLoading() => const Center(child: CircularProgressIndicator()),
            JobDetailLoaded(:final job) => _buildDetailContent(context, job),
            JobError(:final message) => ErrorDisplay(
              message: message,
              onRetry: () =>
                  context.read<JobBloc>().add(LoadJobDetail(widget.jobId)),
            ),
            JobsLoaded() => const SizedBox.shrink(),
            AnalyticsLoaded() => const SizedBox.shrink(),
            SearchResultsLoaded() => const SizedBox.shrink(),
            JobOperationSuccess() =>
              _lastLoadedJob != null
                  ? _buildDetailContent(context, _lastLoadedJob!)
                  : const SizedBox.shrink(),
          };
        },
      ),
    );
  }

  /// Copies a short "company · role" summary so users can paste it into a
  /// note, message, or tracker spreadsheet.
  Future<void> _copySummary(BuildContext context) async {
    final state = context.read<JobBloc>().state;
    final job = state is JobDetailLoaded ? state.job : _lastLoadedJob;
    if (job == null) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      await Clipboard.setData(ClipboardData(text: job.headerLabel));
    } catch (_) {
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text('Could not copy application summary')),
        );
      return;
    }
    if (!mounted) return;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(content: Text('Copied application summary')),
      );
  }

  Future<void> _copyNotes(BuildContext context, String notes) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await Clipboard.setData(ClipboardData(text: notes));
    } catch (_) {
      if (!mounted) return;
      messenger.showSnackBar(
        const SnackBar(content: Text('Could not copy notes')),
      );
      return;
    }
    if (!mounted) return;
    messenger.showSnackBar(const SnackBar(content: Text('Notes copied')));
  }

  Future<void> _copyJobLink(BuildContext context) async {
    final messenger = ScaffoldMessenger.of(context);
    final state = context.read<JobBloc>().state;
    final job = state is JobDetailLoaded ? state.job : _lastLoadedJob;
    final url = job?.jobUrl?.trim();
    if (url == null || url.isEmpty) {
      messenger.showSnackBar(
        const SnackBar(content: Text('No job link saved for this application')),
      );
      return;
    }
    try {
      await Clipboard.setData(ClipboardData(text: url));
      if (!mounted) return;
      messenger.showSnackBar(
        const SnackBar(content: Text('Job link copied to clipboard')),
      );
    } catch (_) {
      if (!mounted) return;
      messenger.showSnackBar(
        const SnackBar(content: Text('Could not copy the job link')),
      );
    }
  }

  Future<void> _openUrl(String url) async {
    final messenger = ScaffoldMessenger.of(context);
    final uri = Uri.tryParse(url.trim());
    // Only hand web URLs to the platform launcher: other schemes (javascript:,
    // file:, intent:) must never be triggered from untrusted application data.
    final scheme = uri?.scheme.toLowerCase();
    if (uri == null ||
        !uri.hasAuthority ||
        (scheme != 'http' && scheme != 'https')) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text('Could not open URL')),
        );
      return;
    }
    try {
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!mounted) return;
      if (!opened) {
        messenger
          ..hideCurrentSnackBar()
          ..showSnackBar(
            const SnackBar(content: Text('Could not open URL')),
          );
      }
    } catch (_) {
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text('Could not open URL')),
        );
    }
  }

  Future<void> _requestStatusChange(
    BuildContext context,
    JobApplication job,
    ApplicationStatus newStatus,
  ) async {
    if (newStatus == job.status) return;
    final isDestructive =
        newStatus == ApplicationStatus.rejected ||
        newStatus == ApplicationStatus.withdrawn;
    if (isDestructive) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text('Mark as ${newStatus.label.toLowerCase()}?'),
          content: const Text(
            'This moves the application to a closed stage. '
            'You can reopen it later.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              style: TextButton.styleFrom(
                foregroundColor: Theme.of(ctx).colorScheme.error,
              ),
              child: Text('Mark as ${newStatus.label}'),
            ),
          ],
        ),
      );
      if (confirmed != true || !context.mounted) return;
    }
    context.read<JobBloc>().add(
      UpdateJob(job.id, UpdateJobParams(status: newStatus)),
    );
  }

  Widget _buildDetailContent(BuildContext context, JobApplication job) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final textTheme = theme.textTheme;
    final secondaryText = AppColors.textSecondaryFor(theme.brightness);
    return SafeArea(
      top: false,
      child: SingleChildScrollView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: EdgeInsets.fromLTRB(
          20,
          20,
          20,
          20 + MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: ExcludeSemantics(
                child: CircleAvatar(
                  radius: 40,
                  backgroundColor: colorScheme.primary.withValues(alpha: 0.15),
                  child: Padding(
                    padding: const EdgeInsets.all(8),
                    child: FittedBox(
                      child: Text(
                        job.companyInitials,
                        style: TextStyle(
                          color: colorScheme.primary,
                          fontSize: 32,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Center(
              child: Semantics(
                header: true,
                child: Text(
                  job.companyName,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 4),
            Center(
              child: Text(
                job.role,
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: textTheme.titleMedium?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                ),
              ),
            ),
            const SizedBox(height: 12),
            Center(child: StatusChip(status: job.status)),
            const SizedBox(height: 8),
            Center(
              child: Text(
                'Applied ${job.daysSinceApplied} '
                '${job.daysSinceApplied == 1 ? 'day' : 'days'} ago'
                ' · ${job.interviewRoundsLabel}',
                textAlign: TextAlign.center,
                style: textTheme.bodySmall?.copyWith(color: secondaryText),
              ),
            ),
            if (job.isStale()) ...[
              const SizedBox(height: 10),
              Center(
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 480),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: colorScheme.tertiaryContainer,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.notifications_active_outlined,
                        size: 14,
                        color: colorScheme.onTertiaryContainer,
                      ),
                      const SizedBox(width: 4),
                      Flexible(
                        child: Text(
                          'No updates in a while — consider following up',
                          style: textTheme.labelSmall?.copyWith(
                            color: colorScheme.onTertiaryContainer,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
            const SizedBox(height: 16),
            _buildStageStepper(context, job),
            const SizedBox(height: 20),
            const Divider(),
            _buildDetailRow(
              context,
              Icons.calendar_today,
              'Applied Date',
              DateFormat('MMMM dd, yyyy').format(job.appliedDate),
            ),
            if (job.location != null)
              _buildDetailRow(
                context,
                Icons.location_on_outlined,
                'Location',
                job.location!,
              ),
            if (job.salaryRange != null)
              _buildDetailRow(
                context,
                Icons.attach_money,
                'Salary Range',
                job.salaryRange!,
              ),
            if (job.jobUrl != null)
              _buildDetailRow(
                context,
                Icons.link,
                'Job URL',
                job.jobUrl!,
                onTap: () => _openUrl(job.jobUrl!),
              ),
            if (job.resumeId != null)
              _buildDetailRow(
                context,
                Icons.description_outlined,
                'Resume',
                'Attached resume',
              ),
            const SizedBox(height: 16),
            if (job.notes != null && job.notes!.isNotEmpty) ...[
              const Divider(),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: Semantics(
                      header: true,
                      child: Text(
                        'Notes',
                        style: textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () => _copyNotes(context, job.notes!),
                    icon: const Icon(Icons.copy_all_outlined),
                    iconSize: 18,
                    tooltip: 'Copy notes',
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              const SizedBox(height: 8),
              // Notes are frequently copied into emails or other trackers, so
              // keep them selectable instead of a static paragraph.
              SelectableText(
                job.notes!,
                style: textTheme.bodyMedium?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                  height: 1.5,
                ),
              ),
            ],
            const SizedBox(height: 24),
            DropdownButtonFormField<ApplicationStatus>(
              initialValue: job.status,
              decoration: const InputDecoration(
                labelText: 'Change Status',
                prefixIcon: Icon(Icons.swap_horiz),
              ),
              items: ApplicationStatus.values.map((status) {
                return DropdownMenuItem(
                  value: status,
                  child: Text(status.value),
                );
              }).toList(),
              onChanged: (newStatus) {
                if (newStatus != null && newStatus != job.status) {
                  _requestStatusChange(context, job, newStatus);
                }
              },
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _confirmDelete(context),
                    icon: const Icon(Icons.delete_outlined),
                    label: const Text('Delete'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: colorScheme.error,
                      side: BorderSide(color: colorScheme.error),
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: FilledButton.icon(
                    onPressed: () {
                      context.push(
                        '${AppConstants.jobsRoute}/${job.id}/edit',
                        extra: job,
                      );
                    },
                    icon: const Icon(Icons.edit),
                    label: const Text('Edit'),
                  ),
                ),
              ],
            ),
            if (job.jobUrl != null) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: () => _openUrl(job.jobUrl!),
                  icon: const Icon(Icons.open_in_new),
                  label: const Text('Open URL'),
                  style: FilledButton.styleFrom(
                    backgroundColor: colorScheme.secondary,
                    foregroundColor: colorScheme.onSecondary,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  Widget _buildStageStepper(BuildContext context, JobApplication job) {
    const progression = [
      ApplicationStatus.saved,
      ApplicationStatus.applied,
      ApplicationStatus.interview,
      ApplicationStatus.offer,
    ];

    final currentIndex = progression.indexOf(job.status);
    final colorScheme = Theme.of(context).colorScheme;

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12),
      decoration: BoxDecoration(
        color: colorScheme.surfaceContainerHighest.withValues(alpha: 0.3),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          for (var index = 0; index < progression.length; index++) ...[
            if (index > 0)
              Expanded(
                child: Container(
                  height: 2,
                  margin: const EdgeInsets.symmetric(horizontal: 2),
                  color: currentIndex != -1 && index <= currentIndex
                      ? colorScheme.primary.withValues(alpha: 0.4)
                      : colorScheme.onSurfaceVariant.withValues(alpha: 0.15),
                ),
              ),
            Flexible(
              flex: 3,
              child: _buildStageNode(
                context,
                job,
                progression[index],
                isPastOrCurrent: currentIndex != -1 && index <= currentIndex,
                isCurrent: progression[index] == job.status,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildStageNode(
    BuildContext context,
    JobApplication job,
    ApplicationStatus stage, {
    required bool isPastOrCurrent,
    required bool isCurrent,
  }) {
    final colorScheme = Theme.of(context).colorScheme;
    final stageLabel = _statusTitle(stage);
    return Tooltip(
      message: 'Set status to $stageLabel',
      child: Semantics(
        button: true,
        selected: isCurrent,
        label: 'Stage: $stageLabel',
        child: InkWell(
          onTap: () => _requestStatusChange(context, job, stage),
          borderRadius: BorderRadius.circular(8),
          child: ExcludeSemantics(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 4),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  CircleAvatar(
                    radius: isCurrent ? 14 : 11,
                    backgroundColor: isCurrent
                        ? colorScheme.primary
                        : isPastOrCurrent
                        ? colorScheme.primary.withValues(alpha: 0.4)
                        : colorScheme.onSurfaceVariant.withValues(alpha: 0.25),
                    child: Icon(
                      isPastOrCurrent ? Icons.check : Icons.circle,
                      size: isCurrent ? 14 : 10,
                      color: isPastOrCurrent
                          ? colorScheme.onPrimary
                          : colorScheme.onSurfaceVariant.withValues(alpha: 0.7),
                    ),
                  ),
                  const SizedBox(height: 4),
                  SizedBox(
                    height: 14,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        stageLabel,
                        maxLines: 1,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: isCurrent
                              ? FontWeight.bold
                              : FontWeight.normal,
                          color: isCurrent
                              ? colorScheme.primary
                              : colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  String _statusTitle(ApplicationStatus status) => status.label;

  Widget _buildDetailRow(
    BuildContext context,
    IconData icon,
    String label,
    String value, {
    VoidCallback? onTap,
  }) {
    final theme = Theme.of(context);
    final row = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 20, color: theme.colorScheme.onSurfaceVariant),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyLarge?.copyWith(
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
        if (onTap != null)
          Icon(Icons.open_in_new, size: 16, color: theme.colorScheme.primary),
      ],
    );

    Widget child = Semantics(
      button: onTap != null,
      link: onTap != null,
      label: onTap != null
          ? '$label: $value. Opens in browser'
          : '$label: $value',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: ExcludeSemantics(child: row),
      ),
    );
    if (onTap != null) {
      child = Tooltip(message: 'Open $label', child: child);
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: child,
    );
  }

  void _confirmDelete(BuildContext context) {
    final state = context.read<JobBloc>().state;
    final job = state is JobDetailLoaded ? state.job : _lastLoadedJob;
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Job'),
        content: Text(
          job == null
              ? 'Are you sure you want to delete this job? '
                    'This cannot be undone.'
              : 'Delete "${job.headerLabel}"? This cannot be undone.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              if (!context.mounted) return;
              // Fall back to the cached job when the bloc is between states
              // (for example during a status refresh); otherwise the delete
              // action would silently do nothing.
              final current = context.read<JobBloc>().state;
              final jobId = current is JobDetailLoaded
                  ? current.job.id
                  : job?.id ?? widget.jobId;
              context.read<JobBloc>().add(DeleteJob(jobId));
            },
            style: TextButton.styleFrom(
              foregroundColor: Theme.of(context).colorScheme.error,
            ),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
  }
}
