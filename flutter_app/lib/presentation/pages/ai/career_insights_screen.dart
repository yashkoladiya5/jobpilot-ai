import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_event.dart';
import 'package:jobpilot_ai/presentation/bloc/career_insights/career_insights_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class CareerInsightsScreen extends StatefulWidget {
  const CareerInsightsScreen({super.key});

  @override
  State<CareerInsightsScreen> createState() => _CareerInsightsScreenState();
}

class _CareerInsightsScreenState extends State<CareerInsightsScreen> {
  bool _isRefreshing = false;

  @override
  void initState() {
    super.initState();
    context.read<CareerInsightsBloc>().add(const LoadCareerInsights());
  }

  Future<void> _refreshInsights() async {
    if (_isRefreshing) return;
    _isRefreshing = true;
    final bloc = context.read<CareerInsightsBloc>();
    // Subscribe before dispatching so a fast emission cannot be missed.
    final terminal = bloc.stream
        .firstWhere(
          (s) => s is CareerInsightsLoaded || s is CareerInsightsError,
        )
        .timeout(const Duration(seconds: 30));
    bloc.add(const RefreshCareerInsights());
    try {
      await terminal;
    } on TimeoutException {
      // Stop the refresh spinner instead of hanging if the bloc never
      // reaches a terminal state.
      return;
    } finally {
      _isRefreshing = false;
    }
  }

  double _safeScore(double score) {
    if (!score.isFinite) return 0;
    return score.clamp(0, 100).toDouble();
  }

  String _clampScore(double score) => _safeScore(score).round().toString();

  void _copyInsights(CareerInsight insight) {
    final buffer = StringBuffer()
      ..writeln('Career Insights')
      ..writeln('Career score: ${_clampScore(insight.careerScore)}/100')
      ..writeln(
        'Interview readiness: ${_clampScore(insight.interviewReadiness)}/100',
      )
      ..writeln('Resume strength: ${_clampScore(insight.resumeStrength)}/100')
      ..writeln(
        'Job match quality: ${_clampScore(insight.jobMatchQuality)}/100',
      )
      ..writeln(
        'Application success rate: '
        '${_clampScore(insight.applicationSuccessRate)}/100',
      );
    if (insight.skillGaps.isNotEmpty) {
      buffer
        ..writeln()
        ..writeln('Skill gaps:')
        ..write(insight.skillGaps.map((gap) => '• $gap\n').join());
    }
    if (insight.recommendations.isNotEmpty) {
      buffer
        ..writeln()
        ..writeln('Recommendations:')
        ..write(
          insight.recommendations
              .asMap()
              .entries
              .map((entry) => '${entry.key + 1}. ${entry.value}\n')
              .join(),
        );
    }
    Clipboard.setData(ClipboardData(text: buffer.toString().trim()));
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Insights copied to clipboard')),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Career Insights'),
        actions: [
          BlocBuilder<CareerInsightsBloc, CareerInsightsState>(
            builder: (context, state) => IconButton(
              icon: const Icon(Icons.copy_all_outlined),
              tooltip: 'Copy insights',
              onPressed: state is CareerInsightsLoaded
                  ? () => _copyInsights(state.insight)
                  : null,
            ),
          ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh insights',
            onPressed: _refreshInsights,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refreshInsights,
        child: BlocBuilder<CareerInsightsBloc, CareerInsightsState>(
          builder: (context, state) {
            return switch (state) {
              CareerInsightsInitial() => const _InsightsShimmer(),
              CareerInsightsLoading() => const _InsightsShimmer(),
              CareerInsightsLoaded(:final insight) => _buildContent(insight),
              CareerInsightsError(:final message) => ErrorDisplay(
                message: message,
                onRetry: () => context.read<CareerInsightsBloc>().add(
                  const LoadCareerInsights(),
                ),
              ),
            };
          },
        ),
      ),
    );
  }

  /// Small pill that summarises whether the career score is moving up or
  /// down since the previous check-in, using the entity's trend helpers.
  Widget _buildTrendChip(ThemeData theme, CareerInsight insight) {
    final isUp = insight.isImproving;
    final isFlat = (insight.recentTrend ?? 0).abs() < 0.05;
    final color = isFlat
        ? theme.colorScheme.onSurface.withValues(alpha: 0.6)
        : (isUp
            ? (theme.brightness == Brightness.dark
                  ? AppColors.darkSuccess
                  : AppColors.successStrong)
            : (theme.brightness == Brightness.dark
                  ? AppColors.errorLight
                  : AppColors.errorStrong));
    return Align(
      alignment: Alignment.centerLeft,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              isFlat
                  ? Icons.trending_flat
                  : (isUp ? Icons.trending_up : Icons.trending_down),
              size: 14,
              color: color,
            ),
            const SizedBox(width: 4),
            Text(
              insight.trendLabel,
              style: theme.textTheme.labelSmall?.copyWith(
                color: color,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildContent(CareerInsight insight) {
    final theme = Theme.of(context);
    final lastUpdated = insight.history.isNotEmpty
        ? DateFormat('MMM dd, yyyy').format(insight.history.last.date)
        : 'Today';

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(24),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Career Insights',
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            Text(
              'Updated: $lastUpdated',
              style: theme.textTheme.bodySmall?.copyWith(
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
            ),
          ],
        ),
        if (insight.recentTrend != null) ...[
          const SizedBox(height: 10),
          _buildTrendChip(theme, insight),
        ],
        const SizedBox(height: 24),
        _buildCareerScore(insight.careerScore),
        const SizedBox(height: 30),
        Text(
          'Score Breakdown',
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        _buildScoreCardsGrid(insight),
        const SizedBox(height: 24),
        Text(
          'Skill Gaps',
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        _buildSkillGaps(insight.skillGaps),
        const SizedBox(height: 24),
        Text(
          'Recommendations',
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 12),
        _buildRecommendations(insight.recommendations),
        const SizedBox(height: 24),
        if (insight.history.isNotEmpty) _buildViewHistoryButton(insight),
        const SizedBox(height: 32),
      ],
    );
  }

  Widget _buildCareerScore(double score) {
    final safeScore = _safeScore(score);
    final color = _scoreColor(safeScore);

    return Center(
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: safeScore / 100),
        duration: const Duration(milliseconds: 1200),
        curve: Curves.easeOutCubic,
        builder: (context, value, _) {
          return SizedBox(
            width: 180,
            height: 180,
            child: Stack(
              alignment: Alignment.center,
              children: [
                SizedBox(
                  width: 180,
                  height: 180,
                  child: CircularProgressIndicator(
                    value: value,
                    strokeWidth: 14,
                    backgroundColor: Theme.of(context).dividerColor,
                    valueColor: AlwaysStoppedAnimation(color),
                    strokeCap: StrokeCap.round,
                  ),
                ),
                Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      '${(value * 100).round()}',
                      style: Theme.of(context).textTheme.displayLarge?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: color,
                      ),
                    ),
                    Text(
                      'Career Score',
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: Theme.of(
                          context,
                        ).colorScheme.onSurface.withValues(alpha: 0.65),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildScoreCardsGrid(CareerInsight insight) {
    return Column(
      children: [
        Row(
          children: [
            Expanded(
              child: _buildScoreCard(
                icon: Icons.record_voice_over,
                label: 'Interview Readiness',
                score: insight.interviewReadiness,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildScoreCard(
                icon: Icons.description,
                label: 'Resume Strength',
                score: insight.resumeStrength,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: _buildScoreCard(
                icon: Icons.work,
                label: 'Job Match Quality',
                score: insight.jobMatchQuality,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _buildScoreCard(
                icon: Icons.trending_up,
                label: 'App. Success Rate',
                score: insight.applicationSuccessRate,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _buildScoreCard({
    required IconData icon,
    required String label,
    required double score,
  }) {
    final safeScore = _safeScore(score);
    final color = _scoreColor(safeScore);

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(icon, color: color, size: 22),
                ),
                const Spacer(),
                Text(
                  '${safeScore.round()}',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: color,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              label,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
            ),
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: safeScore / 100,
                minHeight: 6,
                backgroundColor: Theme.of(context).dividerColor,
                valueColor: AlwaysStoppedAnimation(color),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSkillGaps(List<String> gaps) {
    if (gaps.isEmpty) {
      return Card(
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              const Icon(Icons.check_circle, color: AppColors.success),
              const SizedBox(width: 12),
              Text(
                'No skill gaps identified!',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: gaps
          .map(
            (gap) => Chip(
              label: Text(gap),
              avatar: const Icon(Icons.warning_amber, size: 18),
              backgroundColor: AppColors.warning.withValues(alpha: 0.1),
              side: BorderSide.none,
              padding: const EdgeInsets.symmetric(horizontal: 4),
            ),
          )
          .toList(),
    );
  }

  Widget _buildRecommendations(List<String> recommendations) {
    if (recommendations.isEmpty) {
      return Card(
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Icon(
                Icons.lightbulb_outline,
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
              const SizedBox(width: 12),
              Text(
                'No recommendations yet.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      children: recommendations.asMap().entries.map((entry) {
        final index = entry.key + 1;
        final recommendation = entry.value;
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: InkWell(
            onTap: () => _onRecommendationTap(recommendation, context),
            borderRadius: BorderRadius.circular(12),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: AppColors.success.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Icon(
                      Icons.check,
                      size: 18,
                      color: AppColors.success,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Recommendation $index',
                          style: Theme.of(context).textTheme.labelSmall
                              ?.copyWith(
                                color: Theme.of(
                                  context,
                                ).colorScheme.onSurface.withValues(alpha: 0.65),
                              ),
                        ),
                        const SizedBox(height: 2),
                        Text(recommendation),
                      ],
                    ),
                  ),
                  Icon(
                    Icons.chevron_right,
                    color: Theme.of(
                      context,
                    ).colorScheme.onSurface.withValues(alpha: 0.65),
                    size: 20,
                  ),
                ],
              ),
            ),
          ),
        );
      }).toList(),
    );
  }

  Widget _buildViewHistoryButton(CareerInsight insight) {
    return SizedBox(
      width: double.infinity,
      child: OutlinedButton.icon(
        onPressed: () => _showHistoryDialog(context, insight),
        icon: const Icon(Icons.timeline),
        label: const Text('View History'),
      ),
    );
  }

  void _showHistoryDialog(BuildContext context, CareerInsight insight) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Career Progress'),
        content: SizedBox(
          width: double.maxFinite,
          height: 220,
          child: Column(
            children: [
              Expanded(child: _buildHistoryChart(insight.history)),
              const SizedBox(height: 12),
              Text(
                'Career score trend over time',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  void _onRecommendationTap(String recommendation, BuildContext context) {
    final lower = recommendation.toLowerCase();
    if (lower.contains('resume')) {
      context.goNamed('resumeAnalyses');
    } else if (lower.contains('interview') || lower.contains('prep')) {
      context.goNamed('interviewSessions');
    } else if (lower.contains('match') || lower.contains('job')) {
      context.goNamed('aiMatch');
    } else {
      context.goNamed('aiHub');
    }
  }

  Widget _buildHistoryChart(List<CareerHistoryPoint> history) {
    final sorted = List<CareerHistoryPoint>.from(history)
      ..sort((a, b) => a.date.compareTo(b.date));

    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: CustomPaint(
            size: const Size(double.infinity, 150),
            painter: _HistoryChartPainter(sorted),
          ),
        ),
      ),
    );
  }

  Color _scoreColor(double score) {
    final safeScore = _safeScore(score);
    if (safeScore >= 75) return AppColors.success;
    if (safeScore >= 50) return AppColors.warning;
    return AppColors.error;
  }
}

class _HistoryChartPainter extends CustomPainter {
  final List<CareerHistoryPoint> points;

  _HistoryChartPainter(this.points);

  @override
  void paint(Canvas canvas, Size size) {
    final finitePoints = points.where((p) => p.score.isFinite).toList();
    if (finitePoints.isEmpty) return;

    final paint = Paint()
      ..color = AppColors.primary
      ..strokeWidth = 2.5
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round;

    final dotPaint = Paint()
      ..color = AppColors.primary
      ..style = PaintingStyle.fill;

    if (finitePoints.length == 1) {
      // A single sample has no line to draw; center it instead of dividing
      // by zero, which would place the dot at NaN coordinates.
      canvas.drawCircle(Offset(size.width / 2, size.height / 2), 3, dotPaint);
      return;
    }

    const padding = Offset(30, 20);
    final chartWidth = size.width - padding.dx * 2;
    final chartHeight = size.height - padding.dy * 2;

    final minScore =
        finitePoints.map((p) => p.score).reduce((a, b) => a < b ? a : b);
    final maxScore =
        finitePoints.map((p) => p.score).reduce((a, b) => a > b ? a : b);
    final scoreRange = (maxScore - minScore).clamp(10, double.infinity);

    for (var i = 0; i < finitePoints.length; i++) {
      final x = padding.dx + (i / (finitePoints.length - 1)) * chartWidth;
      final y =
          padding.dy +
          chartHeight -
          ((finitePoints[i].score - minScore) / scoreRange) * chartHeight;

      if (i == 0) {
        canvas.drawCircle(Offset(x, y), 3, dotPaint);
      } else {
        final prevX =
            padding.dx + ((i - 1) / (finitePoints.length - 1)) * chartWidth;
        final prevY =
            padding.dy +
            chartHeight -
            ((finitePoints[i - 1].score - minScore) / scoreRange) *
                chartHeight;
        canvas.drawLine(Offset(prevX, prevY), Offset(x, y), paint);
        canvas.drawCircle(Offset(x, y), 3, dotPaint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant _HistoryChartPainter oldDelegate) =>
      oldDelegate.points != points;
}

class _InsightsShimmer extends StatelessWidget {
  const _InsightsShimmer();
  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        const Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            ShimmerPlaceholder(width: 160, height: 24, borderRadius: 4),
            ShimmerPlaceholder(width: 100, height: 16, borderRadius: 4),
          ],
        ),
        const SizedBox(height: 32),
        const Center(
          child: ShimmerPlaceholder(
            width: 180,
            height: 180,
            shape: BoxShape.circle,
          ),
        ),
        const SizedBox(height: 32),
        const ShimmerPlaceholder(width: 140, height: 20, borderRadius: 4),
        const SizedBox(height: 12),
        ...List.generate(
          4,
          (_) => const Padding(
            padding: EdgeInsets.only(bottom: 12),
            child: ShimmerPlaceholder(width: double.infinity, height: 80),
          ),
        ),
        const SizedBox(height: 16),
        const ShimmerPlaceholder(width: 120, height: 20, borderRadius: 4),
        const SizedBox(height: 12),
        ...List.generate(
          2,
          (_) => const Padding(
            padding: EdgeInsets.only(bottom: 8),
            child: ShimmerPlaceholder(width: double.infinity, height: 60),
          ),
        ),
      ],
    );
  }
}
