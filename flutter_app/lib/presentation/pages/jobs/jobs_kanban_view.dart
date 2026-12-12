import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class JobsKanbanView extends StatelessWidget {
  final List<JobApplication> jobs;

  const JobsKanbanView({super.key, required this.jobs});

  @override
  Widget build(BuildContext context) {
    const columns = [
      ApplicationStatus.saved,
      ApplicationStatus.applied,
      ApplicationStatus.interview,
      ApplicationStatus.offer,
      ApplicationStatus.rejected,
      ApplicationStatus.withdrawn,
    ];

    return ListView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      children: columns.map((status) {
        // Newest applications first within each column so the freshest work is
        // always at the top of the board without re-sorting the source list.
        final columnJobs = jobs.where((j) => j.status == status).toList()
          ..sort((a, b) => b.appliedDate.compareTo(a.appliedDate));
        return _buildKanbanColumn(context, status, columnJobs);
      }).toList(),
    );
  }

  Widget _buildKanbanColumn(
    BuildContext context,
    ApplicationStatus status,
    List<JobApplication> columnJobs,
  ) {
    final theme = Theme.of(context);
    final statusColor = _statusColor(theme, status);
    final statusTitle = _statusTitle(status);

    return Container(
      width: 280,
      margin: const EdgeInsets.symmetric(horizontal: 6),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: theme.dividerColor,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Semantics(
              header: true,
              label: '$statusTitle column, ${columnJobs.length} jobs',
              child: Row(
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(
                      color: statusColor,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    statusTitle,
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 14,
                    ),
                  ),
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: statusColor.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      '${columnJobs.length}',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.bold,
                        color: statusColor,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: DragTarget<JobApplication>(
              onWillAcceptWithDetails: (details) =>
                  details.data.status != status,
              onAcceptWithDetails: (details) {
                final job = details.data;
                context.read<JobBloc>().add(
                  UpdateJob(job.id, UpdateJobParams(status: status)),
                );
              },
              builder: (context, candidateData, rejectedData) {
                final isHovered = candidateData.isNotEmpty;
                return Container(
                  color: isHovered
                      ? statusColor.withValues(alpha: 0.08)
                      : Colors.transparent,
                  child: columnJobs.isEmpty
                      ? Center(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  status.icon,
                                  size: 22,
                                  color: theme.colorScheme.onSurface.withValues(
                                    alpha: 0.35,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  'No ${statusTitle.toLowerCase()} applications',
                                  textAlign: TextAlign.center,
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: theme.colorScheme.onSurface
                                        .withValues(alpha: 0.45),
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Drag a card here to update its status',
                                  textAlign: TextAlign.center,
                                  style: theme.textTheme.labelSmall?.copyWith(
                                    color: theme.colorScheme.onSurface
                                        .withValues(alpha: 0.35),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        )
                      : ListView.builder(
                          // This list lives inside a horizontal board;
                          // keep it out of the primary scroll controller
                          // so pull-to-refresh on the page still works.
                          primary: false,
                          keyboardDismissBehavior:
                              ScrollViewKeyboardDismissBehavior.onDrag,
                          padding: const EdgeInsets.all(8),
                          itemCount: columnJobs.length,
                          itemBuilder: (context, idx) {
                            final job = columnJobs[idx];
                            return _buildDraggableJobCard(context, job);
                          },
                        ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDraggableJobCard(BuildContext context, JobApplication job) {
    return LongPressDraggable<JobApplication>(
      data: job,
      feedback: Material(
        elevation: 6,
        borderRadius: BorderRadius.circular(12),
        color: Theme.of(context).colorScheme.surface,
        child: Container(
          width: 260,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppColors.primary, width: 2),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                job.companyName,
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 14,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                job.role,
                style: TextStyle(
                  fontSize: 12,
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
            ],
          ),
        ),
      ),
      childWhenDragging: ExcludeSemantics(
        child: Opacity(opacity: 0.35, child: _buildCardContent(context, job)),
      ),
      // Give assistive technologies a hint that the card is draggable, since
      // the long-press gesture is not discoverable on its own.
      child: Semantics(
        hint: 'Long press and drag to change status',
        button: true,
        child: _buildCardContent(context, job),
      ),
    );
  }

  Widget _buildCardContent(BuildContext context, JobApplication job) {
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: () => context.push('${AppConstants.jobsRoute}/${job.id}'),
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Text(
                      job.companyName,
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 13,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  if (job.isFavorite)
                    const Tooltip(
                      message: 'Favorite job',
                      child: Icon(Icons.star, color: Colors.amber, size: 16),
                    ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                job.role,
                style: TextStyle(
                  fontSize: 12,
                  color: Theme.of(context).colorScheme.onSurface,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  if (job.location != null) ...[
                    Icon(
                      Icons.location_on_outlined,
                      size: 12,
                      color: Theme.of(
                        context,
                      ).colorScheme.onSurface.withValues(alpha: 0.55),
                      semanticLabel: 'Location',
                    ),
                    const SizedBox(width: 2),
                    Expanded(
                      child: Text(
                        job.location!,
                        style: TextStyle(
                          fontSize: 10,
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.55),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                  Text(
                    DateFormat('MMM d').format(job.appliedDate),
                    style: TextStyle(
                      fontSize: 10,
                      color: Theme.of(
                        context,
                      ).colorScheme.onSurface.withValues(alpha: 0.45),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  String _statusTitle(ApplicationStatus status) => status.label;

  Color _statusColor(ThemeData theme, ApplicationStatus status) {
    final isDark = theme.brightness == Brightness.dark;
    switch (status) {
      case ApplicationStatus.saved:
        return theme.colorScheme.onSurface.withValues(alpha: 0.45);
      case ApplicationStatus.applied:
        return theme.colorScheme.primary;
      case ApplicationStatus.interview:
        return isDark ? AppColors.darkWarning : AppColors.warningStrong;
      case ApplicationStatus.offer:
        return isDark ? AppColors.darkSuccess : AppColors.successStrong;
      case ApplicationStatus.rejected:
        return isDark ? AppColors.errorLight : AppColors.errorStrong;
      case ApplicationStatus.withdrawn:
        return isDark ? AppColors.darkWithdrawn : AppColors.withdrawnStrong;
    }
  }
}
