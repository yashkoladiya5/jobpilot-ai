import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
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
          if (state is JobOperationSuccess) {
            final isDelete = state.message.toLowerCase().contains('deleted');
            ScaffoldMessenger.of(
              context,
            ).showSnackBar(SnackBar(content: Text(state.message)));
            if (isDelete) {
              context.pop();
            } else {
              context.read<JobBloc>().add(LoadJobDetail(widget.jobId));
            }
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
    final summary = job.headerLabel;
    final messenger = ScaffoldMessenger.of(context);
    await Clipboard.setData(ClipboardData(text: summary));
    messenger.showSnackBar(
      const SnackBar(content: Text('Copied application summary')),
    );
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
      messenger.showSnackBar(
        const SnackBar(content: Text('Job link copied to clipboard')),
      );
    } catch (_) {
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
      messenger.showSnackBar(
        const SnackBar(content: Text('Could not open URL')),
      );
      return;
    }
    try {
      final opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      if (!opened) {
        messenger.showSnackBar(
          const SnackBar(content: Text('Could not open URL')),
        );
      }
    } catch (_) {
      messenger.showSnackBar(
        const SnackBar(content: Text('Could not open URL')),
      );
    }
  }

  Widget _buildDetailContent(BuildContext context, JobApplication job) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Center(
            child: CircleAvatar(
              radius: 40,
              backgroundColor: colorScheme.primary.withValues(alpha: 0.15),
              child: Text(
                job.companyName.isNotEmpty
                    ? job.companyName[0].toUpperCase()
                    : '?',
                style: TextStyle(
                  color: colorScheme.primary,
                  fontSize: 32,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ),
          const SizedBox(height: 16),
          Center(
            child: Text(
              job.companyName,
              style: textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Center(
            child: Text(
              job.role,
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
              style: textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurface.withValues(alpha: 0.6),
              ),
            ),
          ),
          if (job.isStale()) ...[
            const SizedBox(height: 10),
            Center(
              child: Container(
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
                    Text(
                      'No updates in a while — consider following up',
                      style: textTheme.labelSmall?.copyWith(
                        color: colorScheme.onTertiaryContainer,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          // Interactive Quick Stage Stepper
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
            Text(
              'Notes',
              style: textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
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
              return DropdownMenuItem(value: status, child: Text(status.value));
            }).toList(),
            onChanged: (newStatus) {
              if (newStatus != null && newStatus != job.status) {
                context.read<JobBloc>().add(
                  UpdateJob(job.id, UpdateJobParams(status: newStatus)),
                );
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

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 12),
      decoration: BoxDecoration(
        color: Theme.of(
          context,
        ).colorScheme.surfaceContainerHighest.withValues(alpha: 0.3),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: progression.map((stage) {
          final stageIdx = progression.indexOf(stage);
          final isPastOrCurrent =
              currentIndex != -1 && stageIdx <= currentIndex;
          final isCurrent = stage == job.status;
          final stageLabel = _statusTitle(stage);
          final primaryColor = Theme.of(context).colorScheme.primary;
          final onSurfaceVariant = Theme.of(
            context,
          ).colorScheme.onSurfaceVariant;

          return Tooltip(
            message: 'Set status to $stageLabel',
            child: Semantics(
              button: true,
              selected: isCurrent,
              label: 'Stage: $stageLabel',
              child: InkWell(
                onTap: () {
                  if (stage != job.status) {
                    context.read<JobBloc>().add(
                      UpdateJob(job.id, UpdateJobParams(status: stage)),
                    );
                  }
                },
                borderRadius: BorderRadius.circular(8),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 4,
                  ),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      CircleAvatar(
                        radius: isCurrent ? 14 : 11,
                        backgroundColor: isCurrent
                            ? primaryColor
                            : isPastOrCurrent
                            ? primaryColor.withValues(alpha: 0.4)
                            : onSurfaceVariant.withValues(alpha: 0.25),
                        child: Icon(
                          isPastOrCurrent ? Icons.check : Icons.circle,
                          size: isCurrent ? 14 : 10,
                          color: isPastOrCurrent
                              ? Theme.of(context).colorScheme.onPrimary
                              : onSurfaceVariant.withValues(alpha: 0.7),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        stageLabel,
                        style: TextStyle(
                          fontSize: 10,
                          fontWeight: isCurrent
                              ? FontWeight.bold
                              : FontWeight.normal,
                          color: isCurrent ? primaryColor : onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        }).toList(),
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
    final row = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          icon,
          size: 20,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(
                  context,
                ).textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w500),
              ),
            ],
          ),
        ),
        if (onTap != null)
          Icon(
            Icons.open_in_new,
            size: 16,
            color: Theme.of(context).colorScheme.primary,
          ),
      ],
    );

    Widget child = Semantics(
      button: onTap != null,
      link: onTap != null,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: row,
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
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete Job'),
        content: const Text('Are you sure you want to delete this job?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              // Fall back to the cached job when the bloc is between states
              // (for example during a status refresh); otherwise the delete
              // action would silently do nothing.
              final state = context.read<JobBloc>().state;
              final jobId = state is JobDetailLoaded
                  ? state.job.id
                  : _lastLoadedJob?.id ?? widget.jobId;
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
