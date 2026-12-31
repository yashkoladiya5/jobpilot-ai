import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_event.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class InterviewResultScreen extends StatefulWidget {
  final String sessionId;

  const InterviewResultScreen({super.key, required this.sessionId});

  @override
  State<InterviewResultScreen> createState() => _InterviewResultScreenState();
}

class _InterviewResultScreenState extends State<InterviewResultScreen> {
  InterviewResult? _lastResult;
  InterviewSession? _lastSession;

  @override
  void initState() {
    super.initState();
    context.read<InterviewBloc>().add(LoadInterviewResult(widget.sessionId));
  }

  void _reload() {
    // Guard against duplicate loads while a previous request is in flight.
    final state = context.read<InterviewBloc>().state;
    if (state is InterviewLoading) return;
    context.read<InterviewBloc>().add(LoadInterviewResult(widget.sessionId));
  }

  double _safeScore(double score) {
    if (!score.isFinite) return 0;
    return score.clamp(0, 100).toDouble();
  }

  Future<void> _copySummary() async {
    final state = context.read<InterviewBloc>().state;
    if (state is! InterviewResultLoaded) return;
    final result = state.result;
    final session = state.session;
    final buffer = StringBuffer()
      ..writeln('Interview results — ${session.companyName} · ${session.role}')
      ..writeln('Overall score: ${_safeScore(result.overallScore).round()}/100');
    if (result.categoryScores.isNotEmpty) {
      buffer.writeln('Category scores:');
      for (final entry in result.categoryScores.entries) {
        buffer.writeln(
          '- ${entry.key}: ${_safeScore(entry.value).round()}/100',
        );
      }
    }
    if (result.strengths.isNotEmpty) {
      buffer
        ..writeln('Strengths:')
        ..write(result.strengths.map((s) => '• $s\n').join());
    }
    if (result.improvementAreas.isNotEmpty) {
      buffer
        ..writeln('Improvement areas:')
        ..write(result.improvementAreas.map((i) => '• $i\n').join());
    }
    if (result.summary.trim().isNotEmpty) {
      buffer
        ..writeln()
        ..writeln(result.summary.trim());
    }
    final messenger = ScaffoldMessenger.of(context);
    try {
      await Clipboard.setData(ClipboardData(text: buffer.toString().trimRight()));
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Interview summary copied to clipboard'),
            behavior: SnackBarBehavior.floating,
          ),
        );
    } catch (_) {
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Could not copy the interview summary'),
            behavior: SnackBarBehavior.floating,
          ),
        );
    }
  }

  Widget _buildErrorBanner(String message) {
    return Card(
      margin: const EdgeInsets.only(bottom: 16),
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
              onPressed: _reload,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget? _cachedContent({String? errorBanner}) {
    final result = _lastResult;
    final session = _lastSession;
    if (result == null || session == null) return null;
    return _buildContent(result, session, errorBanner: errorBanner);
  }

  Widget _onResultLoaded(InterviewResult result, InterviewSession session) {
    _lastResult = result;
    _lastSession = session;
    return _buildContent(result, session);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Interview Results'),
        actions: [
          IconButton(
            icon: const Icon(Icons.copy_all_outlined),
            tooltip: 'Copy summary',
            onPressed: () {
              final state = context.read<InterviewBloc>().state;
              if (state is InterviewResultLoaded) _copySummary();
            },
          ),
        ],
      ),
      body: BlocBuilder<InterviewBloc, InterviewState>(
        builder: (context, state) {
          return switch (state) {
            InterviewResultLoaded(:final result, :final session) =>
              _onResultLoaded(result, session),
            InterviewInitial() ||
            InterviewLoading() => _cachedContent() ?? const _ResultShimmer(),
            InterviewResultLoaded() ||
            InterviewSessionsLoaded() ||
            InterviewSessionLoaded() ||
            InterviewAnswerSubmitting() ||
            InterviewGenerated() => _cachedContent() ?? const _ResultShimmer(),
            InterviewError(:final message) =>
              _cachedContent(errorBanner: message) ??
                  ErrorDisplay(message: message, onRetry: _reload),
          };
        },
      ),
    );
  }

  Widget _buildContent(
    InterviewResult result,
    InterviewSession session, {
    String? errorBanner,
  }) {
    final theme = Theme.of(context);
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        if (errorBanner != null) _buildErrorBanner(errorBanner),
        const SizedBox(height: 8),
        Center(
          child: Column(
            children: [
              Text(
                session.companyName,
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const SizedBox(height: 4),
              Text(
                session.role,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 32),
        _buildOverallScore(result.overallScore),
        const SizedBox(height: 36),
        _buildSectionHeader(theme, 'Category Scores'),
        const SizedBox(height: 12),
        ...result.categoryScores.entries.map(
          (entry) => Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: _buildCategoryBar(entry.key, entry.value),
          ),
        ),
        const SizedBox(height: 28),
        _buildSectionHeader(theme, 'Strengths'),
        const SizedBox(height: 8),
        ...result.strengths.map(
          (s) => _buildBulletRow(
            marker: Container(
              padding: const EdgeInsets.all(2),
              decoration: BoxDecoration(
                color: AppColors.success.withValues(alpha: 0.12),
                shape: BoxShape.circle,
              ),
              child: const Icon(
                Icons.check,
                size: 16,
                color: AppColors.success,
              ),
            ),
            text: s,
          ),
        ),
        if (result.improvementAreas.isNotEmpty) ...[
          const SizedBox(height: 24),
          _buildSectionHeader(
            theme,
            'Improvement Areas',
            color: AppColors.warning,
          ),
          const SizedBox(height: 8),
          ...result.improvementAreas.map(
            (i) => _buildBulletRow(
              marker: const Icon(
                Icons.circle,
                size: 8,
                color: AppColors.warning,
              ),
              text: i,
            ),
          ),
        ],
        if (result.summary.isNotEmpty) ...[
          const SizedBox(height: 28),
          _buildSectionHeader(theme, 'Summary'),
          const SizedBox(height: 8),
          Card(
            margin: EdgeInsets.zero,
            elevation: 1,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(
                    Icons.summarize,
                    color: AppColors.primary,
                    size: 20,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Text(
                      result.summary,
                      style: theme.textTheme.bodyMedium?.copyWith(height: 1.6),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
        if (session.questions.isNotEmpty) ...[
          const SizedBox(height: 28),
          _buildSectionHeader(theme, 'Question Analysis & Model Answers'),
          const SizedBox(height: 12),
          ...session.questions.asMap().entries.map(
            (entry) => _buildQuestionCard(entry.key, entry.value),
          ),
        ],
        const SizedBox(height: 32),
        SafeArea(
          child: Column(
            children: [
              ElevatedButton.icon(
                onPressed: () => _backToSessions(),
                icon: const Icon(Icons.arrow_back),
                label: const Text('Back to Sessions'),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => _practiceAgain(),
                icon: const Icon(Icons.refresh),
                label: const Text('Practice Again'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
      ],
    );
  }

  Widget _buildBulletRow({required Widget marker, required String text}) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          marker,
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              text,
              style: theme.textTheme.bodyMedium?.copyWith(height: 1.4),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildQuestionCard(int index, InterviewQuestion q) {
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: ExpansionTile(
        tilePadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: CircleAvatar(
          backgroundColor: AppColors.primaryLight.withValues(alpha: 0.2),
          radius: 14,
          child: Text(
            '${index + 1}',
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.bold,
              color: AppColors.primary,
            ),
          ),
        ),
        title: Text(
          q.question,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
        ),
        subtitle: Text(
          '${q.category.toUpperCase()} • ${q.difficulty.toUpperCase()}',
          style: TextStyle(
            fontSize: 11,
            color: Theme.of(
              context,
            ).colorScheme.onSurface.withValues(alpha: 0.65),
          ),
        ),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Divider(),
                Text(
                  'Your Answer:',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 12,
                    color: Theme.of(
                      context,
                    ).colorScheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  q.answer != null && q.answer!.isNotEmpty
                      ? q.answer!
                      : '(No response provided)',
                  style: TextStyle(
                    fontSize: 13,
                    fontStyle: q.answer == null || q.answer!.isEmpty
                        ? FontStyle.italic
                        : FontStyle.normal,
                  ),
                ),
                if (q.feedback != null && q.feedback!.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.secondary.withValues(alpha: 0.08),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(
                          Icons.auto_awesome,
                          size: 16,
                          color: AppColors.secondary,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            q.feedback!,
                            style: const TextStyle(fontSize: 12, height: 1.4),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.06),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: AppColors.primary.withValues(alpha: 0.15),
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Row(
                        children: [
                          Icon(
                            Icons.star_outline,
                            size: 16,
                            color: AppColors.primary,
                          ),
                          SizedBox(width: 6),
                          Text(
                            'Recommended STAR Model Framework',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.bold,
                              color: AppColors.primary,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'State a concrete business problem (Situation), quantify your specific role (Task), describe technical/communication steps (Action), and close with quantified impact metrics (Result).',
                        style: TextStyle(
                          fontSize: 12,
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.6),
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSectionHeader(ThemeData theme, String title, {Color? color}) {
    return Row(
      children: [
        Container(
          width: 4,
          height: 20,
          decoration: BoxDecoration(
            color: color ?? AppColors.primary,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 10),
        Text(
          title,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.bold,
            color: color,
          ),
        ),
      ],
    );
  }

  Widget _buildOverallScore(double score) {
    final safeScore = _safeScore(score);
    final color = AppColors.scoreColorFor(
      Theme.of(context).brightness,
      safeScore,
    );
    final rating = safeScore >= 80
        ? 'Excellent!'
        : safeScore >= 50
        ? 'Good Progress'
        : 'Needs Practice';

    return Center(
      child: Semantics(
        label: 'Overall score: ${safeScore.round()} out of 100, $rating',
        excludeSemantics: true,
        child: TweenAnimationBuilder<double>(
          tween: Tween(begin: 0, end: safeScore / 100),
          duration: const Duration(milliseconds: 1500),
          curve: Curves.easeOutCubic,
          builder: (context, value, _) {
            return Column(
              children: [
                SizedBox(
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
                            '${(value * 100).round()}%',
                            style: Theme.of(context).textTheme.displayMedium
                                ?.copyWith(
                                  fontWeight: FontWeight.bold,
                                  color: color,
                                ),
                          ),
                          Text(
                            'Overall Score',
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(
                                  color: Theme.of(context).colorScheme.onSurface
                                      .withValues(alpha: 0.65),
                                ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                  decoration: BoxDecoration(
                    color: color.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    rating,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: color,
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _buildCategoryBar(String category, double score) {
    final safeScore = _safeScore(score);
    final color = AppColors.scoreColorFor(
      Theme.of(context).brightness,
      safeScore,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              children: [
                Icon(Icons.fiber_manual_record, size: 10, color: color),
                const SizedBox(width: 8),
                Text(
                  category,
                  style: const TextStyle(fontWeight: FontWeight.w500),
                ),
              ],
            ),
            Text(
              '${safeScore.round()}%',
              style: TextStyle(fontWeight: FontWeight.w600, color: color),
            ),
          ],
        ),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(6),
          child: LinearProgressIndicator(
            value: safeScore / 100,
            minHeight: 10,
            backgroundColor: Theme.of(context).dividerColor,
            valueColor: AlwaysStoppedAnimation(color),
          ),
        ),
      ],
    );
  }

  void _backToSessions() {
    context.go(AppConstants.aiInterviewSessionsRoute);
  }

  void _practiceAgain() {
    context.go(AppConstants.aiInterviewSessionsRoute);
  }
}

class _ResultShimmer extends StatelessWidget {
  const _ResultShimmer();

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        const Center(
          child: ShimmerPlaceholder(
            width: 180,
            height: 180,
            shape: BoxShape.circle,
          ),
        ),
        const SizedBox(height: 12),
        const Center(
          child: ShimmerPlaceholder(width: 100, height: 24, borderRadius: 20),
        ),
        const SizedBox(height: 36),
        ...List.generate(
          3,
          (_) => const Padding(
            padding: EdgeInsets.only(bottom: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ShimmerPlaceholder(
                  width: double.infinity,
                  height: 16,
                  borderRadius: 4,
                ),
                SizedBox(height: 6),
                ShimmerPlaceholder(
                  width: double.infinity,
                  height: 10,
                  borderRadius: 6,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        ...List.generate(
          3,
          (_) => const Padding(
            padding: EdgeInsets.only(bottom: 8),
            child: ShimmerPlaceholder(
              width: double.infinity,
              height: 20,
              borderRadius: 4,
            ),
          ),
        ),
      ],
    );
  }
}
