import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class JobAnalysesScreen extends StatefulWidget {
  const JobAnalysesScreen({super.key});

  @override
  State<JobAnalysesScreen> createState() => _JobAnalysesScreenState();
}

class _JobAnalysesScreenState extends State<JobAnalysesScreen> {
  List<JobAnalysis>? _lastAnalyses;

  @override
  void initState() {
    super.initState();
    context.read<AiJobBloc>().add(const LoadAllJobAnalyses());
  }

  Future<void> _onRefresh() async {
    final bloc = context.read<AiJobBloc>();
    // Trigger the reload first so the awaited state is the fresh result.
    bloc.add(const LoadAllJobAnalyses());
    try {
      await bloc.stream
          .firstWhere(
            (s) => s is AiJobAnalysesLoaded || s is AiJobError,
          )
          .timeout(const Duration(seconds: 30));
    } on TimeoutException {
      // Stop the refresh spinner instead of hanging if the bloc never
      // reaches a terminal state.
      return;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Job Analyses')),
      body: BlocBuilder<AiJobBloc, AiJobState>(
        builder: (context, state) {
          return switch (state) {
            AiJobInitial() => const _JobAnalysesShimmer(),
            AiJobAnalyzing() =>
              _lastAnalyses != null
                  ? _buildList(_lastAnalyses!)
                  : const _JobAnalysesShimmer(),
            AiJobAnalysesLoaded(:final analyses) => _buildList(
              _lastAnalyses = analyses,
            ),
            AiJobLoaded() =>
              _lastAnalyses != null
                  ? _buildList(_lastAnalyses!)
                  : const _JobAnalysesShimmer(),
            AiJobError(:final message) => ErrorDisplay(
              message: message,
              onRetry: () =>
                  context.read<AiJobBloc>().add(const LoadAllJobAnalyses()),
            ),
          };
        },
      ),
    );
  }

  Widget _buildList(List<JobAnalysis> analyses) {
    if (analyses.isEmpty) {
      // Keep pull-to-refresh available on the empty state as well, so a new
      // analysis created elsewhere can be fetched without leaving the screen.
      return RefreshIndicator(
        onRefresh: _onRefresh,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.analytics_outlined,
                message: 'No job analyses yet',
                subtitle:
                    'Paste a job description in the AI hub to get an instant ATS-style breakdown.',
                actionLabel: 'Analyze a Job',
                onAction: () => context.go(AppConstants.aiHubRoute),
              ),
            ),
          ],
        ),
      );
    }

    // Newest analyses first, independent of the order the API returned, so the
    // most recent result is always the first thing the user sees.
    final ordered = [...analyses]
      ..sort((a, b) => b.analyzedAt.compareTo(a.analyzedAt));

    return RefreshIndicator(
      onRefresh: _onRefresh,
      child: ListView.builder(
        // Keep pull-to-refresh working even when the list is short.
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 8, bottom: 20),
        itemCount: ordered.length,
        itemBuilder: (context, index) {
          final analysis = ordered[index];
          return _buildAnalysisCard(analysis);
        },
      ),
    );
  }

  Widget _buildAnalysisCard(JobAnalysis analysis) {
    final scoreColor = AppColors.scoreColorFor(
      Theme.of(context).brightness,
      analysis.matchScore,
    );

    final title = analysis.jobTitle ?? 'Job Analysis';
    return Semantics(
      button: true,
      label: analysis.matchScore > 0
          ? '$title, match score ${analysis.matchScore.round()} percent'
          : title,
      hint: analysis.gapCount > 0
          ? 'Double tap to open the analysis with ${analysis.gapCount} skill '
              '${analysis.gapCount == 1 ? 'gap' : 'gaps'}'
          : 'Double tap to open the analysis',
      child: Card(
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
        child: InkWell(
          onTap: () {
            context.read<AiJobBloc>().add(LoadJobAnalysis(analysis.id));
            context.push(
              '${AppConstants.aiHubRoute}/job/analysis/${analysis.id}',
            );
          },
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.08),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.work,
                    color: AppColors.primary,
                    size: 24,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 15,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${analysis.requiredSkills.length} required skills',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    if (analysis.matchScore > 0)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: scoreColor.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: Text(
                          '${analysis.matchScore.round()}%',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 13,
                            color: scoreColor,
                          ),
                        ),
                      ),
                    const SizedBox(height: 6),
                    Text(
                      DateFormat('MMM dd').format(analysis.analyzedAt),
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(
                          context,
                        ).colorScheme.onSurface.withValues(alpha: 0.65),
                      ),
                    ),
                  ],
                ),
                const SizedBox(width: 4),
                Icon(
                  Icons.chevron_right,
                  size: 20,
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.4),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _JobAnalysesShimmer extends StatelessWidget {
  const _JobAnalysesShimmer();

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.symmetric(vertical: 8),
      children: List.generate(
        4,
        (_) => const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 5),
          child: ShimmerPlaceholder(width: double.infinity, height: 80),
        ),
      ),
    );
  }
}
