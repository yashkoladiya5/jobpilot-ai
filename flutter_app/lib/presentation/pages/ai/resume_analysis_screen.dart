import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class ResumeAnalysisScreen extends StatefulWidget {
  final String resumeId;

  const ResumeAnalysisScreen({super.key, required this.resumeId});

  @override
  State<ResumeAnalysisScreen> createState() => _ResumeAnalysisScreenState();
}

class _ResumeAnalysisScreenState extends State<ResumeAnalysisScreen> {
  ResumeAnalysis? _lastAnalysis;

  @override
  void initState() {
    super.initState();
    context.read<AiResumeBloc>().add(LoadResumeAnalysis(widget.resumeId));
  }

  Future<void> _refresh() async {
    final bloc = context.read<AiResumeBloc>();
    // Subscribe before dispatching so a fast emission cannot be missed, then
    // bound the wait so the spinner cannot hang if the bloc never settles.
    final terminal = bloc.stream
        .firstWhere(
          (s) => s is AiResumeLoaded || s is AiResumeError,
        )
        .timeout(const Duration(seconds: 30));
    bloc.add(LoadResumeAnalysis(widget.resumeId));
    try {
      await terminal;
    } on TimeoutException {
      return;
    }
  }

  void _reload() {
    context.read<AiResumeBloc>().add(LoadResumeAnalysis(widget.resumeId));
  }

  void _analyzeNow() {
    context.read<AiResumeBloc>().add(AnalyzeResume(widget.resumeId));
  }

  Widget _refreshable(Widget child) {
    return RefreshIndicator(onRefresh: _refresh, child: child);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Resume Analysis'),
      ),
      body: BlocBuilder<AiResumeBloc, AiResumeState>(
        builder: (context, state) {
          return switch (state) {
            AiResumeInitial() => _buildEmptyState(),
            AiResumeAnalyzing() => _lastAnalysis != null
                ? _refreshable(_buildContent(
                    _lastAnalysis!,
                    isAnalyzing: true,
                  ))
                : const _AnalysisShimmer(),
            AiResumeLoaded(:final analysis) =>
              _refreshable(_buildContent(_lastAnalysis = analysis)),
            AiResumeAnalysesLoaded() => _lastAnalysis != null
                ? _refreshable(_buildContent(_lastAnalysis!))
                : _buildEmptyState(),
            AiResumeError(:final message) => _lastAnalysis != null
                ? _refreshable(_buildContent(
                    _lastAnalysis!,
                    errorBanner: message,
                  ))
                : ErrorDisplay(
                    message: message,
                    onRetry: _reload,
                  ),
          };
        },
      ),
      bottomNavigationBar: _buildBottomBar(),
    );
  }

  Widget _buildEmptyState() {
    return EmptyState(
      icon: Icons.analytics_outlined,
      message: 'No Analysis Yet',
      subtitle:
          'Run an AI-powered analysis to get ATS scoring\nand personalized resume feedback.',
      actionLabel: 'Analyze Now',
      onAction: _analyzeNow,
    );
  }

  Widget _buildAnalyzingBanner() {
    return Card(
      margin: EdgeInsets.zero,
      color: AppColors.primary.withValues(alpha: 0.06),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: AppColors.primary,
                  ),
                ),
                const SizedBox(width: 12),
                Semantics(
                  liveRegion: true,
                  child: Text(
                    'Running AI analysis...',
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: AppColors.primary,
                          fontWeight: FontWeight.w500,
                        ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: const LinearProgressIndicator(minHeight: 4),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorBanner(String message) {
    return Card(
      margin: EdgeInsets.zero,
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
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: AppColors.error,
                      ),
                ),
              ),
            ),
            TextButton.icon(
              onPressed: _reload,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBottomBar() {
    return BlocBuilder<AiResumeBloc, AiResumeState>(
      builder: (context, state) {
        // Once results exist, offer a re-run that keeps the old analysis on
        // screen instead of hiding the bar entirely.
        if (state is AiResumeAnalyzing) return const SizedBox.shrink();
        final hasResult = state is AiResumeLoaded || _lastAnalysis != null;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: hasResult
                ? OutlinedButton.icon(
                    onPressed: _analyzeNow,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Re-run analysis'),
                  )
                : ElevatedButton.icon(
                    onPressed: _analyzeNow,
                    icon: const Icon(Icons.auto_awesome),
                    label: const Text('Analyze Now'),
                  ),
          ),
        );
      },
    );
  }

  Widget _buildContent(
    ResumeAnalysis analysis, {
    bool isAnalyzing = false,
    String? errorBanner,
  }) {
    final theme = Theme.of(context);
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        if (errorBanner != null) ...[
          _buildErrorBanner(errorBanner),
          const SizedBox(height: 16),
        ],
        if (isAnalyzing) ...[
          _buildAnalyzingBanner(),
          const SizedBox(height: 16),
        ],
        _buildScoreCircle(analysis.clampedScore),
        const SizedBox(height: 28),
        _buildSectionHeader(theme, 'Strengths', Icons.check_circle_outline),
        const SizedBox(height: 10),
        _buildSkillChips(
          analysis.strengths,
          backgroundColor: AppColors.success.withValues(alpha: 0.1),
          avatar: const Icon(Icons.check_circle, size: 18, color: AppColors.success),
        ),
        const SizedBox(height: 24),
        _buildSectionHeader(theme, 'Weaknesses', Icons.warning_amber_outlined),
        const SizedBox(height: 10),
        _buildSkillChips(
          analysis.weaknesses,
          backgroundColor: AppColors.error.withValues(alpha: 0.1),
          avatar: const Icon(Icons.warning_amber, size: 18, color: AppColors.error),
        ),
        const SizedBox(height: 24),
        _buildSectionHeader(theme, 'Missing Keywords', Icons.highlight_off_outlined),
        const SizedBox(height: 10),
        _buildSkillChips(
          analysis.missingKeywords,
          backgroundColor: Colors.transparent,
          borderColor: AppColors.warning.withValues(alpha: 0.5),
        ),
        const SizedBox(height: 24),
        _buildSectionHeader(theme, 'Suggestions', Icons.lightbulb_outline),
        const SizedBox(height: 10),
        ...analysis.suggestions.asMap().entries.map((entry) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 26,
                height: 26,
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Center(
                  child: Text(
                    '${entry.key + 1}',
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: AppColors.primary,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  entry.value,
                  style: theme.textTheme.bodyMedium?.copyWith(height: 1.5),
                ),
              ),
            ],
          ),
        )),
        const SizedBox(height: 20),
        _buildInfoCard(
          icon: Icons.work_history,
          title: 'Experience Summary',
          content: analysis.experienceSummary,
        ),
        const SizedBox(height: 12),
        _buildInfoCard(
          icon: Icons.psychology,
          title: 'Skills Summary',
          content: analysis.skillsSummary,
        ),
        const SizedBox(height: 12),
        _buildFeedbackCard(analysis.recruiterFeedback),
        const SizedBox(height: 20),
        Text(
          'Analyzed on ${DateFormat('MMM dd, yyyy').format(analysis.createdAt)}',
          style: theme.textTheme.bodySmall?.copyWith(
            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.65),
          ),
        ),
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _buildSkillChips(
    List<String> items, {
    required Color backgroundColor,
    Color? borderColor,
    Widget? avatar,
  }) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: items
          .map((s) => Chip(
                avatar: avatar,
                label: Text(s, style: const TextStyle(fontSize: 13)),
                backgroundColor: backgroundColor,
                side: borderColor == null
                    ? BorderSide.none
                    : BorderSide(color: borderColor),
                padding: const EdgeInsets.symmetric(
                  horizontal: 4,
                  vertical: 2,
                ),
              ))
          .toList(),
    );
  }

  Widget _buildSectionHeader(ThemeData theme, String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 20, color: AppColors.primary),
        const SizedBox(width: 8),
        Text(
          title,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
      ],
    );
  }

  Widget _buildScoreCircle(int score) {
    final color = score >= 80
        ? AppColors.success
        : score >= 50
            ? AppColors.warning
            : AppColors.error;
    return Center(
      child: Semantics(
        label: 'ATS score: $score out of 100',
        excludeSemantics: true,
        child: SizedBox(
          width: 190,
          height: 190,
          child: Stack(
          alignment: Alignment.center,
          children: [
            TweenAnimationBuilder<double>(
              tween: Tween(begin: 0, end: score / 100),
              duration: const Duration(milliseconds: 1200),
              curve: Curves.easeOutCubic,
              builder: (context, value, child) {
                return SizedBox(
                  width: 190,
                  height: 190,
                  child: CircularProgressIndicator(
                    value: value,
                    strokeWidth: 14,
                    backgroundColor: Theme.of(context).dividerColor,
                    valueColor: AlwaysStoppedAnimation(color),
                    strokeCap: StrokeCap.round,
                  ),
                );
              },
            ),
            Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  '$score',
                  style: Theme.of(context).textTheme.displayMedium?.copyWith(
                    fontWeight: FontWeight.bold,
                    color: color,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'ATS Score',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.65),
                    fontWeight: FontWeight.w500,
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

  Widget _buildInfoCard({
    required IconData icon,
    required String title,
    required String content,
  }) {
    final theme = Theme.of(context);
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
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Icon(icon, size: 18, color: AppColors.primary),
                ),
                const SizedBox(width: 10),
                Text(
                  title,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Text(
              content,
              style: theme.textTheme.bodyMedium?.copyWith(
                height: 1.6,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFeedbackCard(String feedback) {
    final theme = Theme.of(context);
    return Card(
      margin: EdgeInsets.zero,
      color: AppColors.primary.withValues(alpha: 0.04),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: AppColors.primary.withValues(alpha: 0.1)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.format_quote,
              size: 28,
              color: AppColors.primary.withValues(alpha: 0.3),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Recruiter Feedback',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.bold,
                      color: AppColors.primary,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    feedback,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontStyle: FontStyle.italic,
                      height: 1.6,
                      color: Theme.of(context).colorScheme.onSurface,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AnalysisShimmer extends StatelessWidget {
  const _AnalysisShimmer();

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        const Center(
          child: ShimmerPlaceholder(width: 190, height: 190, shape: BoxShape.circle),
        ),
        const SizedBox(height: 32),
        ...List.generate(6, (_) => const Padding(
          padding: EdgeInsets.only(bottom: 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ShimmerPlaceholder(width: 140, height: 18, borderRadius: 4),
              SizedBox(height: 12),
              ShimmerPlaceholder(width: double.infinity, height: 80),
            ],
          ),
        )),
      ],
    );
  }
}
