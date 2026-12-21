import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/auth/auth_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_state.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_event.dart';
import 'package:jobpilot_ai/presentation/bloc/dashboard/dashboard_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';
import 'package:jobpilot_ai/presentation/widgets/stats_card.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  @override
  void initState() {
    super.initState();
    context.read<DashboardBloc>().add(const LoadDashboard());
    context.read<CareerInsightsBloc>().add(const LoadCareerInsights());
  }

  Future<void> _refresh() async {
    final dashboardBloc = context.read<DashboardBloc>();
    context.read<CareerInsightsBloc>().add(const RefreshCareerInsights());
    dashboardBloc.add(const RefreshDashboard());
    try {
      await dashboardBloc.stream
          .firstWhere(
            (state) =>
                state is DashboardLoaded ||
                state is DashboardExportSuccess ||
                state is DashboardError,
          )
          .timeout(const Duration(seconds: 30));
    } on TimeoutException {
      // Stop the refresh spinner instead of hanging forever if the bloc never
      // reaches a terminal state.
      return;
    } on StateError {
      return;
    }
  }

  Future<void> _confirmLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Log out?'),
        content: const Text('You will need to sign in again to continue.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Theme.of(ctx).colorScheme.error,
              foregroundColor: Theme.of(ctx).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Log Out'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) {
      context.read<AuthBloc>().add(const LogoutRequested());
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('JobPilot AI'),
        actions: [
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Log out',
            onPressed: _confirmLogout,
          ),
        ],
      ),
      body: RefreshIndicator(
        color: Theme.of(context).colorScheme.primary,
        backgroundColor: Theme.of(context).colorScheme.surface,
        strokeWidth: 3.0,
        onRefresh: _refresh,
        child: BlocBuilder<DashboardBloc, DashboardState>(
          builder: (context, state) {
            return switch (state) {
              DashboardInitial() => const _DashboardShimmer(),
              DashboardLoading() => const _DashboardShimmer(),
              DashboardLoaded(:final stats) => _buildDashboardContent(
                context,
                stats,
              ),
              DashboardExportSuccess(:final stats) => _buildDashboardContent(
                context,
                stats,
              ),
              DashboardError(:final message) => ErrorDisplay(
                message: message,
                onRetry: () =>
                    context.read<DashboardBloc>().add(const LoadDashboard()),
              ),
            };
          },
        ),
      ),
    );
  }

  Widget _buildDashboardContent(BuildContext context, DashboardStats stats) {
    if (stats.isEmpty) {
      // A brand-new account has nothing to chart; guide the user to the first
      // useful action instead of showing a wall of zeroes.
      return ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
        children: [
          SizedBox(height: MediaQuery.sizeOf(context).height * 0.15),
          EmptyState.noApplications(
            onAdd: () => context.push(AppConstants.jobCreateRoute),
          ),
        ],
      );
    }
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      children: [
        _buildCareerInsightsSection(context),
        const SizedBox(height: 28),
        _buildStatsGrid(context, stats),
        const SizedBox(height: 24),
        if (stats.totalApplications == 0)
          _buildPipelineEmptyState(context)
        else
          _buildPipelineSummaryBar(context, stats),
        const SizedBox(height: 24),
        _buildQuickActions(context),
        const SizedBox(height: 24),
        Text(
          'Recent Applications',
          style: Theme.of(
            context,
          ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 12),
        if (stats.recentApplications.isEmpty)
          EmptyState.noApplications(onAdd: () => context.goNamed('jobs'))
        else
          ...stats.recentApplications
              .take(5)
              .map((app) => _buildRecentApplicationItem(context, app)),
      ],
    );
  }

  Widget _buildStatsGrid(BuildContext context, DashboardStats stats) {
    final theme = Theme.of(context);
    final brightness = theme.brightness;
    final cards = <Widget>[
      _buildStatsCard(
        context,
        icon: Icons.work_outline,
        color: theme.colorScheme.primary,
        number: stats.totalApplications.toString(),
        label: 'Total Applications',
        expand: true,
      ),
      _buildStatsCard(
        context,
        icon: Icons.star_border,
        color: brightness == Brightness.dark
            ? AppColors.darkWarning
            : AppColors.warning,
        number: stats.savedCount.toString(),
        label: 'Saved Jobs',
        expand: true,
      ),
      _buildStatsCard(
        context,
        icon: Icons.timelapse,
        color: brightness == Brightness.dark
            ? AppColors.darkInfo
            : AppColors.info,
        number: stats.activeApplications.toString(),
        label: 'Active Pipeline',
        expand: true,
      ),
      _buildStatsCard(
        context,
        icon: Icons.people_outline,
        color: brightness == Brightness.dark
            ? AppColors.secondaryLight
            : AppColors.secondary,
        number: stats.interviewCount.toString(),
        label: 'Interviews',
        expand: true,
      ),
      _buildStatsCard(
        context,
        icon: Icons.check_circle_outline,
        color: AppColors.deltaColorFor(brightness, positive: true),
        number: stats.offerCount.toString(),
        label: 'Offers',
        expand: true,
      ),
      _buildStatsCard(
        context,
        icon: Icons.trending_up,
        color: AppColors.deltaColorFor(
          brightness,
          positive: stats.hasRecentActivity,
        ),
        number: stats.recentActivity.toString(),
        label: 'Recent Activity',
        route: '/ai/pipeline',
        expand: true,
      ),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = AppBreakpoints.statColumnsFor(constraints.maxWidth);
        const spacing = 12.0;
        final itemWidth =
            (constraints.maxWidth - spacing * (columns - 1)) / columns;
        return Wrap(
          spacing: spacing,
          runSpacing: spacing,
          children: [
            for (final card in cards)
              SizedBox(width: itemWidth, child: card),
          ],
        );
      },
    );
  }

  Widget _buildPipelineEmptyState(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: theme.dividerColor),
      ),
      child: Row(
        children: [
          ExcludeSemantics(
            child: Icon(
              Icons.filter_alt_outlined,
              color: theme.colorScheme.primary,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Semantics(
              label:
                  'No pipeline activity yet. Add your first application to see stage-by-stage progress.',
              excludeSemantics: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'No pipeline activity yet',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'Add your first application to see stage-by-stage progress.',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.65),
                    ),
                  ),
                ],
              ),
            ),
          ),
          TextButton(
            onPressed: () => context.push(AppConstants.jobCreateRoute),
            child: const Text('Add'),
          ),
        ],
      ),
    );
  }

  Widget _buildStatsCard(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String number,
    required String label,
    String route = '/jobs',
    bool expand = false,
  }) {
    return StatsCard(
      icon: icon,
      iconBackgroundColor: color,
      number: number,
      label: label,
      expand: expand,
      onTap: () => context.go(route),
    );
  }

  Widget _buildPipelineSummaryBar(BuildContext context, DashboardStats stats) {
    final theme = Theme.of(context);
    final brightness = theme.brightness;
    final stages = <_PipelineStage>[
      _PipelineStage(
        'SAVED',
        'Saved',
        brightness == Brightness.dark
            ? AppColors.darkWarning
            : AppColors.warning,
      ),
      _PipelineStage('APPLIED', 'Applied', theme.colorScheme.primary),
      _PipelineStage(
        'INTERVIEW',
        'Interview',
        brightness == Brightness.dark
            ? AppColors.secondaryLight
            : AppColors.secondary,
      ),
      _PipelineStage(
        'OFFER',
        'Offer',
        AppColors.deltaColorFor(brightness, positive: true),
      ),
      _PipelineStage(
        'REJECTED',
        'Rejected',
        AppColors.deltaColorFor(brightness, positive: false),
      ),
      _PipelineStage(
        'WITHDRAWN',
        'Withdrawn',
        brightness == Brightness.dark
            ? AppColors.darkWithdrawn
            : AppColors.withdrawnStrong,
      ),
    ];

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: theme.dividerColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Application Pipeline Status',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              InkWell(
                onTap: () => context.go(AppConstants.aiPipelineRoute),
                borderRadius: BorderRadius.circular(8),
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 6,
                    vertical: 2,
                  ),
                  child: Row(
                    children: [
                      Text(
                        'Analytics',
                        style: TextStyle(
                          fontSize: 12,
                          color: theme.colorScheme.primary,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      Icon(
                        Icons.chevron_right,
                        size: 16,
                        color: theme.colorScheme.primary,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Row(
            children: stages.map((stage) {
              final count = stats.countFor(stage.status);
              return Expanded(
                child: Semantics(
                  label: '${stage.label}: $count',
                  excludeSemantics: true,
                  child: Container(
                    margin: const EdgeInsets.symmetric(horizontal: 4),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 2,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: stage.color.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Column(
                      children: [
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: Text(
                            '$count',
                            maxLines: 1,
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.bold,
                              color: stage.color,
                            ),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          stage.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: theme.colorScheme.onSurface.withValues(
                              alpha: 0.6,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 16,
            runSpacing: 4,
            children: [
              _buildConversionLabel(
                context,
                icon: Icons.people_outline,
                text: 'Interview rate '
                    '${stats.interviewRatePercent}%',
              ),
              _buildConversionLabel(
                context,
                icon: Icons.emoji_events_outlined,
                text: 'Offer rate ${stats.offerRatePercent}%',
              ),
            ],
          ),
        ],
      ),
    );
  }

  /// A compact icon + caption used under the pipeline bar to surface
  /// conversion rates without a second chart.
  Widget _buildConversionLabel(
    BuildContext context, {
    required IconData icon,
    required String text,
  }) {
    final theme = Theme.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(
          icon,
          size: 14,
          color: theme.colorScheme.onSurface.withValues(alpha: 0.5),
        ),
        const SizedBox(width: 4),
        Text(
          text,
          style: theme.textTheme.labelSmall?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.65),
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }

  Widget _buildCareerInsightsSection(BuildContext context) {
    return BlocBuilder<CareerInsightsBloc, CareerInsightsState>(
      builder: (context, state) {
        return switch (state) {
          CareerInsightsInitial() ||
          CareerInsightsLoading() => _buildCIShimmer(),
          CareerInsightsLoaded(:final insight) => _buildCICard(
            context,
            insight,
          ),
          CareerInsightsError() => const SizedBox.shrink(),
        };
      },
    );
  }

  Widget _buildCICard(BuildContext context, dynamic insight) {
    final theme = Theme.of(context);
    final score = insight.careerScore.round();
    final color = AppColors.scoreColorFor(theme.brightness, score.toDouble());
    void openInsights() => context.goNamed('careerInsights');

    return Semantics(
      button: true,
      label: 'Career Insights. Career health score $score out of 100.',
      excludeSemantics: true,
      onTap: openInsights,
      child: Card(
        margin: EdgeInsets.zero,
        child: InkWell(
          onTap: openInsights,
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                SizedBox(
                  width: 56,
                  height: 56,
                  child: Stack(
                    alignment: Alignment.center,
                    children: [
                      SizedBox(
                        width: 56,
                        height: 56,
                        child: CircularProgressIndicator(
                          value: insight.careerScore / 100,
                          strokeWidth: 5,
                          backgroundColor: theme.dividerColor,
                          valueColor: AlwaysStoppedAnimation(color),
                          strokeCap: StrokeCap.round,
                        ),
                      ),
                      Text(
                        '$score',
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 16,
                          color: color,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Career Insights',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Your overall career health score',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurface.withValues(
                            alpha: 0.6,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                TextButton(
                  onPressed: openInsights,
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text('View'),
                      SizedBox(width: 2),
                      Icon(Icons.arrow_forward, size: 16),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildCIShimmer() {
    return Semantics(
      label: 'Loading career insights',
      liveRegion: true,
      child: ShimmerPlaceholder.card(height: 88),
    );
  }

  Widget _buildQuickActions(BuildContext context) {
    final theme = Theme.of(context);
    final brightness = theme.brightness;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'Quick Actions',
          style: theme.textTheme.titleLarge?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              _buildActionCard(
                context,
                icon: Icons.auto_awesome,
                label: 'Analyze a Resume',
                color: theme.colorScheme.primary,
                onTap: () => context.goNamed('aiHub'),
              ),
              const SizedBox(width: 12),
              _buildActionCard(
                context,
                icon: Icons.work,
                label: 'Match a Job',
                color: brightness == Brightness.dark
                    ? AppColors.secondaryLight
                    : AppColors.secondary,
                onTap: () => context.goNamed('aiMatch'),
              ),
              const SizedBox(width: 12),
              _buildActionCard(
                context,
                icon: Icons.record_voice_over,
                label: 'Start Interview Prep',
                color: brightness == Brightness.dark
                    ? AppColors.darkWarning
                    : AppColors.warning,
                onTap: () => context.goNamed('interviewSessions'),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildActionCard(
    BuildContext context, {
    required IconData icon,
    required String label,
    required Color color,
    required VoidCallback onTap,
  }) {
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: Card(
        margin: EdgeInsets.zero,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: Container(
            width: 150,
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(icon, color: color, size: 28),
                ),
                const SizedBox(height: 12),
                Text(
                  label,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(
                      context,
                    ).colorScheme.onSurface.withValues(alpha: 0.7),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildRecentApplicationItem(
    BuildContext context,
    RecentApplication app,
  ) {
    final theme = Theme.of(context);
    final applicationStatus = ApplicationStatus.values.firstWhere(
      (e) => e.value == app.status,
      orElse: () => ApplicationStatus.saved,
    );

    return MergeSemantics(
      child: Card(
        margin: const EdgeInsets.only(bottom: 8),
        child: ListTile(
          onTap: () => context.goNamed('jobs'),
          leading: CircleAvatar(
            backgroundColor: theme.colorScheme.primary.withValues(alpha: 0.15),
            child: Text(
              app.companyName.isNotEmpty
                  ? app.companyName[0].toUpperCase()
                  : '?',
              style: TextStyle(
                color: theme.colorScheme.primary,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          title: Text(
            app.companyName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
          subtitle: Text(
            app.role,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          trailing: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              StatusChip(status: applicationStatus),
              const SizedBox(height: 4),
              Text(
                DateFormat('MMM dd, yyyy').format(app.appliedDate),
                maxLines: 1,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DashboardShimmer extends StatelessWidget {
  const _DashboardShimmer();
  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: 'Loading dashboard',
      liveRegion: true,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        children: [
          ShimmerPlaceholder.card(height: 88),
          const SizedBox(height: 24),
          LayoutBuilder(
            builder: (context, constraints) {
              final columns = AppBreakpoints.statColumnsFor(
                constraints.maxWidth,
              );
              const spacing = 12.0;
              final itemWidth =
                  (constraints.maxWidth - spacing * (columns - 1)) / columns;
              return Wrap(
                spacing: spacing,
                runSpacing: spacing,
                children: List.generate(
                  6,
                  (_) => SizedBox(
                    width: itemWidth,
                    child: ShimmerPlaceholder.card(
                      height: 132,
                      showContent: false,
                    ),
                  ),
                ),
              );
            },
          ),
          const SizedBox(height: 24),
          ShimmerPlaceholder.card(height: 180),
          const SizedBox(height: 24),
          const ShimmerPlaceholder(width: 160, height: 20, borderRadius: 8),
          const SizedBox(height: 12),
          ShimmerPlaceholder.list(),
        ],
      ),
    );
  }
}

class _PipelineStage {
  const _PipelineStage(this.status, this.label, this.color);

  final String status;
  final String label;
  final Color color;
}
