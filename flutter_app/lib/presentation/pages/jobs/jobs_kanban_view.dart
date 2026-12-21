import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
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
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class JobsKanbanView extends StatefulWidget {
  final List<JobApplication> jobs;

  const JobsKanbanView({super.key, required this.jobs});

  @override
  State<JobsKanbanView> createState() => _JobsKanbanViewState();
}

class _JobsKanbanViewState extends State<JobsKanbanView> {
  static const List<ApplicationStatus> _columns = [
    ApplicationStatus.saved,
    ApplicationStatus.applied,
    ApplicationStatus.interview,
    ApplicationStatus.offer,
    ApplicationStatus.rejected,
    ApplicationStatus.withdrawn,
  ];

  static final DateFormat _shortDate = DateFormat('MMM d');

  final ScrollController _boardController = ScrollController();

  @override
  void dispose() {
    _boardController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        // Size columns from the shared breakpoints so phones show one column
        // with a peek of the next, while tablets and desktop fit more.
        final visibleColumns = AppBreakpoints.columnsFor(constraints.maxWidth);
        final columnWidth = ((constraints.maxWidth - 24) / visibleColumns)
            .clamp(240.0, 320.0)
            .toDouble();
        return Semantics(
          container: true,
          label: 'Kanban board',
          hint: 'Swipe horizontally to see more stages',
          child: Scrollbar(
            controller: _boardController,
            thumbVisibility: true,
            scrollbarOrientation: ScrollbarOrientation.bottom,
            child: ListView(
              controller: _boardController,
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
              children: [
                for (final status in _columns)
                  _buildKanbanColumn(
                    context,
                    status,
                    _jobsFor(status),
                    width: columnWidth,
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  List<JobApplication> _jobsFor(ApplicationStatus status) {
    // Newest applications first within each column so the freshest work is
    // always at the top of the board without re-sorting the source list.
    return widget.jobs.where((j) => j.status == status).toList()
      ..sort((a, b) => b.appliedDate.compareTo(a.appliedDate));
  }

  Widget _buildKanbanColumn(
    BuildContext context,
    ApplicationStatus status,
    List<JobApplication> columnJobs, {
    required double width,
  }) {
    final theme = Theme.of(context);
    final statusColor = _statusColor(theme, status);
    final statusTitle = _statusTitle(status);
    final isEmpty = columnJobs.isEmpty;

    return Container(
      key: ValueKey(status),
      width: width,
      margin: const EdgeInsets.symmetric(horizontal: 6),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: theme.dividerColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: Semantics(
              header: true,
              excludeSemantics: true,
              label: '$statusTitle column, ${columnJobs.length} '
                  '${columnJobs.length == 1 ? 'job' : 'jobs'}',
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
                // Confirm the drop with haptics and a live announcement so
                // the move is perceivable even when the board reloads.
                HapticFeedback.selectionClick();
                if (context.mounted) {
                  ScaffoldMessenger.of(context)
                    ..hideCurrentSnackBar()
                    ..showSnackBar(
                      SnackBar(
                        content: Text(
                          '${job.companyName} — ${job.role} moved to $statusTitle',
                        ),
                        behavior: SnackBarBehavior.floating,
                      ),
                    );
                }
                context.read<JobBloc>().add(
                  UpdateJob(job.id, UpdateJobParams(status: status)),
                );
              },
              builder: (context, candidateData, rejectedData) {
                final isHovered = candidateData.isNotEmpty;
                return Semantics(
                  container: true,
                  label: '$statusTitle drop zone',
                  hint: 'Drop a job card here to move it to $statusTitle',
                  child: Container(
                    color: isHovered
                        ? statusColor.withValues(alpha: 0.08)
                        : Colors.transparent,
                    child: isEmpty
                        ? Center(
                            child: Semantics(
                              excludeSemantics: true,
                              label:
                                  'No ${statusTitle.toLowerCase()} '
                                  'applications. Drag a card here to update '
                                  'its status.',
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      status.icon,
                                      size: 22,
                                      color: theme.colorScheme.onSurface
                                          .withValues(alpha: 0.35),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'No ${statusTitle.toLowerCase()} applications',
                                      textAlign: TextAlign.center,
                                      style: theme.textTheme.bodySmall
                                          ?.copyWith(
                                            color: theme.colorScheme.onSurface
                                                .withValues(alpha: 0.45),
                                          ),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      'Drag a card here to update its status',
                                      textAlign: TextAlign.center,
                                      style: theme.textTheme.labelSmall
                                          ?.copyWith(
                                            color: theme.colorScheme.onSurface
                                                .withValues(alpha: 0.35),
                                          ),
                                    ),
                                  ],
                                ),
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
      key: ValueKey('job-${job.id}'),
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
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 14,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                job.role,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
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
      // the long-press gesture is not discoverable on its own, plus explicit
      // move actions so the board is usable without drag and drop.
      child: Semantics(
        hint: 'Long press and drag to change status',
        button: true,
        customSemanticsActions: _moveActionsFor(context, job),
        child: _buildCardContent(context, job),
      ),
    );
  }

  Map<CustomSemanticsAction, VoidCallback> _moveActionsFor(
    BuildContext context,
    JobApplication job,
  ) {
    final actions = <CustomSemanticsAction, VoidCallback>{};
    for (final status in _columns) {
      if (status == job.status) continue;
      actions[CustomSemanticsAction(
        label: 'Move to ${_statusTitle(status)}',
      )] = () {
        context.read<JobBloc>().add(
          UpdateJob(job.id, UpdateJobParams(status: status)),
        );
      };
    }
    return actions;
  }

  Widget _buildCardContent(BuildContext context, JobApplication job) {
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurface.withValues(alpha: 0.55);
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      elevation: 1,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: InkWell(
        onTap: () => context.push('${AppConstants.jobsRoute}/${job.id}'),
        borderRadius: BorderRadius.circular(12),
        hoverColor: theme.colorScheme.primary.withValues(alpha: 0.04),
        focusColor: theme.colorScheme.primary.withValues(alpha: 0.08),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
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
                  color: theme.colorScheme.onSurface,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  if (job.location != null) ...[
                    Icon(
                      Icons.location_on_outlined,
                      size: 12,
                      color: muted,
                      semanticLabel: 'Location',
                    ),
                    const SizedBox(width: 2),
                    Expanded(
                      child: Text(
                        job.location!,
                        style: TextStyle(fontSize: 10, color: muted),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                  Text(
                    _shortDate.format(job.appliedDate),
                    style: TextStyle(
                      fontSize: 10,
                      color: theme.colorScheme.onSurface.withValues(
                        alpha: 0.45,
                      ),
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
