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
import 'package:jobpilot_ai/presentation/widgets/stats_card.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';
import 'package:shimmer/shimmer.dart';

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
        color: AppColors.primary,
        backgroundColor: Theme.of(context).colorScheme.surface,
        strokeWidth: 3.0,
        onRefresh: () async {
          context.read<DashboardBloc>().add(const RefreshDashboard());
          context.read<CareerInsightsBloc>().add(const RefreshCareerInsights());
        },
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
    final interviewCount = stats.interviewCount;
    final savedCount = stats.savedCount;
    final offerCount = stats.offerCount;

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      children: [
        _buildCareerInsightsSection(context),
        const SizedBox(height: 28),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: [
              _buildStatsCard(
                context,
                icon: Icons.work_outline,
                color: AppColors.primary,
                number: stats.totalApplications.toString(),
                label: 'Total Applications',
              ),
              _buildStatsCard(
                context,
                icon: Icons.star_border,
                color: AppColors.warning,
                number: savedCount.toString(),
                label: 'Saved Jobs',
              ),
              _buildStatsCard(
                context,
                icon: Icons.timelapse,
                color: AppColors.info,
                number: stats.activeApplications.toString(),
                label: 'Active Pipeline',
              ),
              _buildStatsCard(
                context,
                icon: Icons.people_outline,
                color: AppColors.secondary,
                number: interviewCount.toString(),
                label: 'Interviews',
              ),
              _buildStatsCard(
                context,
                icon: Icons.check_circle_outline,
                color: AppColors.success,
                number: offerCount.toString(),
                label: 'Offers',
              ),
              _buildStatsCard(
                context,
                icon: Icons.trending_up,
                color: AppColors.secondary,
                number: stats.recentActivity.toString(),
                label: 'Recent Activity',
                route: '/ai/pipeline',
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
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

  Widget _buildStatsCard(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String number,
    required String label,
    String route = '/jobs',
  }) {
    return InkWell(
      onTap: () => context.go(route),
      borderRadius: BorderRadius.circular(16),
      child: StatsCard(
        icon: icon,
        iconBackgroundColor: color,
        number: number,
        label: label,
      ),
    );
  }

  Widget _buildPipelineSummaryBar(BuildContext context, DashboardStats stats) {
    final theme = Theme.of(context);
    final stages = [
      {'status': 'SAVED', 'label': 'Saved', 'color': AppColors.warning},
      {'status': 'APPLIED', 'label': 'Applied', 'color': AppColors.primary},
      {
        'status': 'INTERVIEW',
        'label': 'Interview',
        'color': AppColors.secondary,
      },
      {'status': 'OFFER', 'label': 'Offer', 'color': AppColors.success},
      {'status': 'REJECTED', 'label': 'Rejected', 'color': AppColors.error},
      {
        'status': 'WITHDRAWN',
        'label': 'Withdrawn',
        'color': AppColors.withdrawnStrong,
      },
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
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Application Pipeline Status',
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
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
            children: stages.map((st) {
              final count = stats.byStatus
                  .where((s) => s.status == st['status'])
                  .fold(0, (sum, s) => sum + s.count);
              return Expanded(
                child: Container(
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  decoration: BoxDecoration(
                    color: (st['color'] as Color).withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Column(
                    children: [
                      Text(
                        '$count',
                        style: TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.bold,
                          color: st['color'] as Color,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        st['label'] as String,
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: theme.colorScheme.onSurface.withValues(
                            alpha: 0.6,
                          ),
                        ),
                      ),
                    ],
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
    final score = insight.careerScore.round();
    final color = score >= 75
        ? AppColors.success
        : score >= 50
        ? AppColors.warning
        : AppColors.error;

    return Card(
      margin: EdgeInsets.zero,
      child: InkWell(
        onTap: () => context.goNamed('careerInsights'),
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
                        backgroundColor: Theme.of(context).dividerColor,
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
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Your overall career health score',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(
                          context,
                        ).colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: () => context.goNamed('careerInsights'),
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
    );
  }

  Widget _buildCIShimmer() {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Shimmer.fromColors(
      baseColor: isDark ? AppColors.shimmerBaseDark : AppColors.shimmerBase,
      highlightColor: isDark
          ? AppColors.shimmerHighlightDark
          : AppColors.shimmerHighlight,
      child: Card(
        margin: EdgeInsets.zero,
        child: Container(
          height: 88,
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
    );
  }

  Widget _buildQuickActions(BuildContext context) {
    final theme = Theme.of(context);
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
                color: AppColors.primary,
                onTap: () => context.goNamed('aiHub'),
              ),
              const SizedBox(width: 12),
              _buildActionCard(
                context,
                icon: Icons.work,
                label: 'Match a Job',
                color: AppColors.secondary,
                onTap: () => context.goNamed('aiMatch'),
              ),
              const SizedBox(width: 12),
              _buildActionCard(
                context,
                icon: Icons.record_voice_over,
                label: 'Start Interview Prep',
                color: AppColors.warning,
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
    return Card(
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
    );
  }

  Widget _buildRecentApplicationItem(
    BuildContext context,
    RecentApplication app,
  ) {
    final applicationStatus = ApplicationStatus.values.firstWhere(
      (e) => e.value == app.status,
      orElse: () => ApplicationStatus.saved,
    );

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: ListTile(
        onTap: () => context.goNamed('jobs'),
        leading: CircleAvatar(
          backgroundColor: AppColors.primary.withValues(alpha: 0.15),
          child: Text(
            app.companyName.isNotEmpty ? app.companyName[0].toUpperCase() : '?',
            style: const TextStyle(
              color: AppColors.primary,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        title: Text(
          app.companyName,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Text(app.role),
        trailing: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            StatusChip(status: applicationStatus),
            const SizedBox(height: 4),
            Text(
              DateFormat('MMM dd, yyyy').format(app.appliedDate),
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.6),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DashboardShimmer extends StatelessWidget {
  const _DashboardShimmer();
  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final base = isDark ? AppColors.shimmerBaseDark : AppColors.shimmerBase;
    final highlight = isDark
        ? AppColors.shimmerHighlightDark
        : AppColors.shimmerHighlight;
    final surface = Theme.of(context).colorScheme.surface;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Shimmer.fromColors(
          baseColor: base,
          highlightColor: highlight,
          child: Card(
            margin: EdgeInsets.zero,
            child: Container(
              height: 88,
              decoration: BoxDecoration(
                color: surface,
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
        ),
        const SizedBox(height: 24),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: List.generate(
              4,
              (_) => Padding(
                padding: const EdgeInsets.only(right: 12),
                child: Shimmer.fromColors(
                  baseColor: base,
                  highlightColor: highlight,
                  child: Container(
                    width: 150,
                    height: 100,
                    decoration: BoxDecoration(
                      color: surface,
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 24),
        Shimmer.fromColors(
          baseColor: base,
          highlightColor: highlight,
          child: Container(
            height: 20,
            width: 120,
            decoration: BoxDecoration(
              color: surface,
              borderRadius: BorderRadius.circular(4),
            ),
          ),
        ),
        const SizedBox(height: 12),
        ...List.generate(
          3,
          (_) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Shimmer.fromColors(
              baseColor: base,
              highlightColor: highlight,
              child: Container(
                height: 72,
                decoration: BoxDecoration(
                  color: surface,
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
