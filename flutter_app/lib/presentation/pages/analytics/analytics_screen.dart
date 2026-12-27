import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_event.dart';
import 'package:jobpilot_ai/presentation/bloc/analytics/analytics_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:shimmer/shimmer.dart';

class AnalyticsScreen extends StatefulWidget {
  const AnalyticsScreen({super.key});

  @override
  State<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends State<AnalyticsScreen> {
  String _selectedTimeframe = 'All Time';
  final List<String> _timeframes = ['30 Days', '90 Days', '6 Months', 'All Time'];
  @override
  void initState() {
    super.initState();
    context.read<AnalyticsBloc>().add(const RefreshAllAnalytics());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pipeline Analytics'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh analytics',
            onPressed: () =>
                context.read<AnalyticsBloc>().add(const RefreshAllAnalytics()),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          final bloc = context.read<AnalyticsBloc>();
          // Fire the refresh first, then await its resulting state with a
          // timeout so the spinner cannot hang if the bloc never settles.
          bloc.add(const RefreshAllAnalytics());
          try {
            await bloc.stream
                .firstWhere(
                  (s) => s is AnalyticsLoaded || s is AnalyticsError,
                )
                .timeout(const Duration(seconds: 30));
          } on TimeoutException {
            return;
          }
        },
        child: BlocBuilder<AnalyticsBloc, AnalyticsState>(
          builder: (context, state) {
            return switch (state) {
              AnalyticsInitial() => const SizedBox.shrink(),
              AnalyticsLoading() => const _AnalyticsShimmer(),
              AnalyticsLoaded(:final analytics, :final timeline) =>
                _buildContent(analytics, timeline),
              AnalyticsError(:final message) => ErrorDisplay(
                  message: message,
                  onRetry: () => context
                      .read<AnalyticsBloc>()
                      .add(const RefreshAllAnalytics()),
                ),
            };
          },
        ),
      ),
    );
  }

  Widget _buildContent(
      PipelineAnalytics analytics, List<TimelineEntry>? timeline) {
    if (analytics.totalApplications == 0) {
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          _buildHeader(analytics),
          const SizedBox(height: 32),
          Container(
            padding: const EdgeInsets.all(28),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surface,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: Theme.of(context).dividerColor),
            ),
            child: Column(
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    shape: BoxShape.circle,
                  ),
                  child: const Icon(
                    Icons.insights_outlined,
                    size: 48,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  'No Pipeline Analytics Yet',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                      ),
                ),
                const SizedBox(height: 8),
                Text(
                  'Track your applications, interview invites, and offers to unlock conversion funnels, response rate analytics, and weekly activity charts.',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: Theme.of(context)
                            .colorScheme
                            .onSurface
                            .withValues(alpha: 0.6),
                        height: 1.4,
                      ),
                ),
                const SizedBox(height: 24),
                ElevatedButton.icon(
                  onPressed: () => Navigator.of(context).maybePop(),
                  icon: const Icon(Icons.arrow_back),
                  label: const Text('Back to Dashboard'),
                  style: ElevatedButton.styleFrom(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 24, vertical: 12),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      );
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _buildHeader(analytics),
        const SizedBox(height: 16),
        _buildTimeframeFilter(),
        const SizedBox(height: 20),
        _buildQuickMetricsSummary(analytics),
        const SizedBox(height: 24),
        _buildSuccessRateRing(analytics),
        const SizedBox(height: 28),
        _buildFunnelSection(analytics),
        const SizedBox(height: 28),
        _buildSectionTitle('Status Breakdown'),
        const SizedBox(height: 12),
        _buildStatusBreakdown(analytics.byStatus),
        const SizedBox(height: 28),
        _buildSectionTitle('Conversion Rates'),
        const SizedBox(height: 12),
        _buildConversionRates(analytics.conversionRates),
        const SizedBox(height: 28),
        _buildSectionTitle('Top Companies'),
        const SizedBox(height: 12),
        _buildTopCompanies(analytics.topCompanies),
        const SizedBox(height: 28),
        _buildSectionTitle('Monthly Trend'),
        const SizedBox(height: 12),
        _buildMonthlyTrend(analytics.monthlyTrend),
        if (timeline != null && timeline.isNotEmpty) ...[
          const SizedBox(height: 28),
          _buildSectionTitle('Weekly Activity'),
          const SizedBox(height: 12),
          _buildTimelineSection(timeline),
        ],
        const SizedBox(height: 32),
      ],
    );
  }

  Widget _buildSectionTitle(String title) {
    return Text(
      title,
      style: Theme.of(context)
          .textTheme
          .titleMedium
          ?.copyWith(fontWeight: FontWeight.bold),
    );
  }

  Widget _buildEmptyDataCard(String message) {
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Center(
          child: Text(
            message,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: AppColors.textSecondary,
                ),
          ),
        ),
      ),
    );
  }

  Widget _buildHeader(PipelineAnalytics analytics) {
    final onSurface = Theme.of(context).colorScheme.onSurface;
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'My Application Pipeline',
                style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: Theme.of(context).colorScheme.primary,
                    ),
              ),
              const SizedBox(height: 6),
              Text(
                'Tracking ${analytics.totalApplications} total applications across the board',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: onSurface.withValues(alpha: 0.6),
                    ),
              ),
            ],
          ),
        ),
        Text(
          '${analytics.averageDaysInPipeline.toStringAsFixed(1)} days avg',
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: onSurface.withValues(alpha: 0.6),
              ),
        ),
      ],
    );
  }

  Widget _buildTimeframeFilter() {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: _timeframes.map((tf) {
          final isSelected = _selectedTimeframe == tf;
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(tf),
              selected: isSelected,
              selectedColor: AppColors.primaryLight.withValues(alpha: 0.2),
              onSelected: (_) => setState(() => _selectedTimeframe = tf),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildQuickMetricsSummary(PipelineAnalytics analytics) {
    final responseRate = analytics.conversionRates.appliedToInterview;
    final offerRate = analytics.conversionRates.interviewToOffer;
    return Row(
      children: [
        _buildMetricCard(
          icon: Icons.mark_email_read_outlined,
          label: 'Response Rate',
          value: '${(responseRate * 100).round()}%',
          caption: responseRate > 0.2 ? 'Above industry avg' : 'Needs attention',
          color: AppColors.primary,
          textColor: AppColors.primaryDark,
        ),
        const SizedBox(width: 12),
        _buildMetricCard(
          icon: Icons.workspace_premium_outlined,
          label: 'Interview-to-Offer',
          value: '${(offerRate * 100).round()}%',
          caption: offerRate > 0.3 ? 'High conversion' : 'Normal benchmark',
          color: AppColors.success,
        ),
      ],
    );
  }

  Widget _buildMetricCard({
    required IconData icon,
    required String label,
    required String value,
    required String caption,
    required Color color,
    Color? textColor,
  }) {
    final valueColor = textColor ?? color;
    final theme = Theme.of(context);
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: color.withValues(alpha: 0.2)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, size: 16, color: color),
                const SizedBox(width: 4),
                Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: valueColor)),
              ],
            ),
            const SizedBox(height: 6),
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: valueColor)),
            const SizedBox(height: 2),
            Text(
              caption,
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSuccessRateRing(PipelineAnalytics analytics) {
    final rate = analytics.conversionRates.overallSuccessRate;
    final color = _rateColor(rate);

    return Center(
      child: Semantics(
        label: 'Overall success rate ${rate.toStringAsFixed(1)} percent',
        excludeSemantics: true,
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: rate / 100),
          duration: const Duration(milliseconds: 1200),
          curve: Curves.easeOutCubic,
          builder: (context, value, _) {
            return SizedBox(
              width: 160,
              height: 160,
              child: Stack(
                alignment: Alignment.center,
                children: [
                  SizedBox(
                    width: 160,
                    height: 160,
                    child: CircularProgressIndicator(
                      value: value,
                      strokeWidth: 12,
                      backgroundColor: AppColors.divider,
                      valueColor: AlwaysStoppedAnimation(color),
                      strokeCap: StrokeCap.round,
                    ),
                  ),
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        '${(value * 100).round()}%',
                        style: Theme.of(context)
                            .textTheme
                            .displaySmall
                            ?.copyWith(
                              fontWeight: FontWeight.bold,
                              color: color,
                            ),
                      ),
                      Text(
                        'Success Rate',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: AppColors.textSecondary,
                            ),
                      ),
                    ],
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildFunnelSection(PipelineAnalytics analytics) {
    final statuses = analytics.byStatus;
    if (statuses.isEmpty) {
      return _buildEmptyDataCard('No funnel data available');
    }

    final funnelOrder = ['SAVED', 'APPLIED', 'INTERVIEW', 'OFFER'];

    final orderedStatuses = funnelOrder
        .map((s) => statuses.firstWhere(
              (st) => st.status.toUpperCase() == s,
              orElse: () => StatusCount(status: s, count: 0, percentage: 0),
            ))
        .toList();

    final maxCount = orderedStatuses
        .map((s) => s.count)
        .reduce((a, b) => a > b ? a : b);

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          children: [
            for (var i = 0; i < orderedStatuses.length; i++) ...[
              _buildFunnelRow(
                orderedStatuses[i],
                _statusColor(orderedStatuses[i].status),
                maxCount,
              ),
              if (i < orderedStatuses.length - 1) ...[
                const SizedBox(height: 4),
                _buildConversionArrow(
                  i < orderedStatuses.length - 1
                      ? orderedStatuses[i + 1].count
                      : 0,
                  orderedStatuses[i].count,
                ),
                const SizedBox(height: 4),
              ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildFunnelRow(
      StatusCount statusCount, Color color, int maxCount) {
    final fraction = maxCount > 0 ? statusCount.count / maxCount : 0.0;

    return Row(
      children: [
        SizedBox(
          width: 80,
          child: Text(
            statusCount.status,
            style: Theme.of(context).textTheme.labelMedium?.copyWith(
                  color: AppColors.textSecondary,
                  fontWeight: FontWeight.w600,
                ),
          ),
        ),
        Expanded(
          child: LayoutBuilder(
            builder: (context, constraints) {
              return Stack(
                children: [
                  Container(
                    height: 32,
                    decoration: BoxDecoration(
                      color: AppColors.divider,
                      borderRadius: BorderRadius.circular(6),
                    ),
                  ),
                  TweenAnimationBuilder<double>(
                    tween: Tween(begin: 0, end: fraction),
                    duration: const Duration(milliseconds: 800),
                    curve: Curves.easeOutCubic,
                    builder: (context, value, _) {
                      return Container(
                        height: 32,
                        width: constraints.maxWidth * value,
                        decoration: BoxDecoration(
                          color: color.withValues(alpha: 0.85),
                          borderRadius: BorderRadius.circular(6),
                        ),
                      );
                    },
                  ),
                ],
              );
            },
          ),
        ),
        const SizedBox(width: 12),
        SizedBox(
          width: 40,
          child: Text(
            '${statusCount.count}',
            style: Theme.of(context).textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
            textAlign: TextAlign.end,
          ),
        ),
      ],
    );
  }

  Widget _buildConversionArrow(int nextCount, int currentCount) {
    final rate = currentCount > 0
        ? ((nextCount / currentCount) * 100).toStringAsFixed(0)
        : '0';

    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.arrow_downward, size: 16, color: AppColors.textHint),
        const SizedBox(width: 4),
        Text(
          '$rate%',
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
                color: AppColors.textSecondary,
              ),
        ),
      ],
    );
  }

  Widget _buildStatusBreakdown(List<StatusCount> statuses) {
    if (statuses.isEmpty) {
      return _buildEmptyDataCard('No status data available');
    }

    return Column(
      children: statuses.map((status) {
        final color = _statusColor(status.status);
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              children: [
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    status.status,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.w500,
                        ),
                  ),
                ),
                Text(
                  '${status.count}',
                  style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: color,
                      ),
                ),
                const SizedBox(width: 12),
                SizedBox(
                  width: 50,
                  child: Text(
                    '${status.percentage.toStringAsFixed(1)}%',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: AppColors.textSecondary,
                        ),
                    textAlign: TextAlign.end,
                  ),
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildConversionRates(ConversionRates rates) {
    final metrics = [
      _ConversionMetric(
        label: 'Applied \u2192 Interview',
        rate: rates.appliedToInterview,
      ),
      _ConversionMetric(
        label: 'Interview \u2192 Offer',
        rate: rates.interviewToOffer,
      ),
      _ConversionMetric(
        label: 'Overall Success',
        rate: rates.overallSuccessRate,
      ),
    ];

    return Column(
      children: metrics.map((metric) {
        final color = _rateColor(metric.rate);
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      metric.label,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w500,
                          ),
                    ),
                    Text(
                      '${metric.rate.toStringAsFixed(1)}%',
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                            fontWeight: FontWeight.bold,
                            color: color,
                          ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: metric.rate / 100,
                    minHeight: 6,
                    backgroundColor: AppColors.divider,
                    valueColor: AlwaysStoppedAnimation(color),
                  ),
                ),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildTopCompanies(List<CompanyCount> companies) {
    if (companies.isEmpty) {
      return _buildEmptyDataCard('No company data available');
    }

    final maxCount =
        companies.map((c) => c.count).reduce((a, b) => a > b ? a : b);

    return Column(
      children: companies.map((company) {
        final fraction = maxCount > 0 ? company.count / maxCount : 0.0;
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: Text(
                        company.company,
                        style:
                            Theme.of(context).textTheme.bodyMedium?.copyWith(
                                  fontWeight: FontWeight.w500,
                                ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    Text(
                      '${company.count}',
                      style:
                          Theme.of(context).textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.bold,
                                color: AppColors.primary,
                              ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                _buildAnimatedBar(fraction),
              ],
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildAnimatedBar(double fraction, {Color? color}) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: fraction.clamp(0.0, 1.0)),
      duration: const Duration(milliseconds: 800),
      curve: Curves.easeOutCubic,
      builder: (context, value, _) {
        return ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(
            value: value,
            minHeight: 6,
            backgroundColor: AppColors.divider,
            valueColor: AlwaysStoppedAnimation(color ?? AppColors.primary),
          ),
        );
      },
    );
  }

  Widget _buildMonthlyTrend(List<MonthlyTrend> trends) {
    if (trends.isEmpty) {
      return _buildEmptyDataCard('No trend data available');
    }

    final maxValue = trends.fold<int>(
      0,
      (max, t) => math.max(
          max, math.max(t.applications, math.max(t.interviews, t.offers))),
    );

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                _buildLegendDot(AppColors.primary, 'Applications'),
                const SizedBox(width: 16),
                _buildLegendDot(AppColors.warning, 'Interviews'),
                const SizedBox(width: 16),
                _buildLegendDot(AppColors.success, 'Offers'),
              ],
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 160,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final barAreaWidth = constraints.maxWidth;
                  final groupWidth = barAreaWidth / trends.length;
                  final barWidth = groupWidth * 0.22;

                  return Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: trends.map((trend) {
                      final appHeight = maxValue > 0
                          ? (trend.applications / maxValue) * 130
                          : 0.0;
                      final intHeight = maxValue > 0
                          ? (trend.interviews / maxValue) * 130
                          : 0.0;
                      final offerHeight = maxValue > 0
                          ? (trend.offers / maxValue) * 130
                          : 0.0;

                      return SizedBox(
                        width: groupWidth,
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                _buildBar(appHeight, barWidth, AppColors.primary),
                                const SizedBox(width: 2),
                                _buildBar(
                                    intHeight, barWidth, AppColors.warning),
                                const SizedBox(width: 2),
                                _buildBar(
                                    offerHeight, barWidth, AppColors.success),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              trend.month,
                              style: Theme.of(context)
                                  .textTheme
                                  .labelSmall
                                  ?.copyWith(color: AppColors.textSecondary),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBar(double height, double width, Color color) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: height),
      duration: const Duration(milliseconds: 600),
      curve: Curves.easeOutCubic,
      builder: (context, value, _) {
        return Container(
          width: width,
          height: value,
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.85),
            borderRadius: const BorderRadius.vertical(top: Radius.circular(3)),
          ),
        );
      },
    );
  }

  Widget _buildLegendDot(Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 4),
        Text(
          label,
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
                color: AppColors.textSecondary,
              ),
        ),
      ],
    );
  }

  Widget _buildTimelineSection(List<TimelineEntry> timeline) {
    final maxCount =
        timeline.fold<int>(0, (max, t) => math.max(max, t.count));

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Min height keeps an all-zero chart readable, while letting the
            // bars grow past the 120px floor when the value/week labels push
            // the total above it instead of overflowing a rigid box.
            ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 120),
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final itemWidth = constraints.maxWidth / timeline.length;
                  return Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: timeline.map((entry) {
                      final fraction =
                          maxCount > 0 ? entry.count / maxCount : 0.0;
                      final barHeight = fraction * 90;
                      final color = _timelineColor(entry);

                      return SizedBox(
                        width: itemWidth,
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            Text(
                              '${entry.count}',
                              style: Theme.of(context)
                                  .textTheme
                                  .labelSmall
                                  ?.copyWith(
                                    color: AppColors.textSecondary,
                                    fontSize: 9,
                                  ),
                            ),
                            const SizedBox(height: 2),
                            TweenAnimationBuilder<double>(
                              tween: Tween(begin: 0, end: barHeight),
                              duration: const Duration(milliseconds: 600),
                              curve: Curves.easeOutCubic,
                              builder: (context, value, _) {
                                return Container(
                                  height: value,
                                  decoration: BoxDecoration(
                                    color: color,
                                    borderRadius: BorderRadius.circular(3),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 4),
                            Text(
                              entry.week,
                              style: Theme.of(context)
                                  .textTheme
                                  .labelSmall
                                  ?.copyWith(
                                    color: AppColors.textHint,
                                    fontSize: 8,
                                  ),
                              overflow: TextOverflow.ellipsis,
                              maxLines: 1,
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Color _rateColor(double rate) {
    if (rate >= 60) return AppColors.success;
    if (rate >= 30) return AppColors.warning;
    return AppColors.error;
  }

  Color _statusColor(String status) {
    switch (status.toUpperCase()) {
      case 'SAVED':
        return AppColors.textSecondary;
      case 'APPLIED':
        return AppColors.primary;
      case 'INTERVIEW':
        return AppColors.warning;
      case 'OFFER':
        return AppColors.success;
      case 'REJECTED':
        return AppColors.error;
      default:
        return AppColors.textSecondary;
    }
  }

  Color _timelineColor(TimelineEntry entry) {
    final statuses = entry.statuses;
    if (statuses.containsKey('OFFER') && statuses['OFFER']! > 0) {
      return AppColors.success;
    }
    if (statuses.containsKey('INTERVIEW') && statuses['INTERVIEW']! > 0) {
      return AppColors.warning;
    }
    return AppColors.primary;
  }
}

class _ConversionMetric {
  final String label;
  final double rate;

  const _ConversionMetric({required this.label, required this.rate});
}

class _AnalyticsShimmer extends StatelessWidget {
  const _AnalyticsShimmer();

  Widget _box(
    BuildContext context,
    double height, [
    double? width,
    bool circle = false,
  ]) {
    return Container(
      height: height,
      width: width,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        shape: circle ? BoxShape.circle : BoxShape.rectangle,
        borderRadius: circle ? null : BorderRadius.circular(4),
      ),
    );
  }

  Widget _row(BuildContext context, double height) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: _box(context, height, double.infinity),
    );
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Shimmer.fromColors(
      baseColor: isDark ? AppColors.shimmerBaseDark : AppColors.shimmerBase,
      highlightColor: isDark
          ? AppColors.shimmerHighlightDark
          : AppColors.shimmerHighlight,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _box(context, 24, 200),
              _box(context, 14, 80),
            ],
          ),
          const SizedBox(height: 32),
          Center(child: _box(context, 160, 160, true)),
          const SizedBox(height: 28),
          _box(context, 140, double.infinity),
          const SizedBox(height: 28),
          _box(context, 20, 140),
          const SizedBox(height: 12),
          ...List.generate(4, (_) => _row(context, 52)),
          const SizedBox(height: 28),
          _box(context, 20, 140),
          const SizedBox(height: 12),
          ...List.generate(3, (_) => _row(context, 68)),
          const SizedBox(height: 28),
          _box(context, 20, 120),
          const SizedBox(height: 12),
          _box(context, 200, double.infinity),
        ],
      ),
    );
  }
}
