import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class ResumeAnalysesScreen extends StatefulWidget {
  const ResumeAnalysesScreen({super.key});

  @override
  State<ResumeAnalysesScreen> createState() => _ResumeAnalysesScreenState();
}

class _ResumeAnalysesScreenState extends State<ResumeAnalysesScreen> {
  List<ResumeAnalysis>? _lastAnalyses;

  @override
  void initState() {
    super.initState();
    context.read<AiResumeBloc>().add(const LoadAllResumeAnalyses());
  }

  Future<void> _onRefresh() async {
    final bloc = context.read<AiResumeBloc>();
    // Trigger the reload first so the awaited state is the fresh result.
    bloc.add(const LoadAllResumeAnalyses());
    try {
      await bloc.stream
          .firstWhere(
            (s) => s is AiResumeAnalysesLoaded || s is AiResumeError,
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
      appBar: AppBar(title: const Text('Resume Analyses')),
      body: BlocBuilder<AiResumeBloc, AiResumeState>(
        builder: (context, state) {
          return switch (state) {
            AiResumeInitial() => const _AnalysesShimmer(),
            AiResumeAnalyzing() =>
              _lastAnalyses != null
                  ? _buildList(_lastAnalyses!)
                  : const _AnalysesShimmer(),
            AiResumeAnalysesLoaded(:final analyses) => _buildList(
              _lastAnalyses = analyses,
            ),
            AiResumeLoaded() =>
              _lastAnalyses != null
                  ? _buildList(_lastAnalyses!)
                  : const _AnalysesShimmer(),
            AiResumeError(:final message) => ErrorDisplay(
              message: message,
              onRetry: () => context.read<AiResumeBloc>().add(
                const LoadAllResumeAnalyses(),
              ),
            ),
          };
        },
      ),
    );
  }

  Widget _buildList(List<ResumeAnalysis> analyses) {
    if (analyses.isEmpty) {
      return RefreshIndicator(
        onRefresh: _onRefresh,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.fact_check_outlined,
                message: 'No resume analyses yet',
                subtitle:
                    'Upload a resume in the vault, then run an AI analysis to see ATS feedback here.',
                actionLabel: 'Go to Resumes',
                onAction: () => context.go(AppConstants.resumesRoute),
              ),
            ),
          ],
        ),
      );
    }

    // Newest analyses first, independent of the API's ordering, so a freshly
    // generated analysis always appears at the top of the list.
    final ordered = [...analyses]
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));

    return RefreshIndicator(
      onRefresh: _onRefresh,
      child: ListView.builder(
        // Keep pull-to-refresh working even when the list is short.
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.only(top: 8, bottom: 16),
        itemCount: ordered.length,
        itemBuilder: (context, index) {
          final analysis = ordered[index];
          return _buildAnalysisCard(analysis);
        },
      ),
    );
  }

  Widget _buildAnalysisCard(ResumeAnalysis analysis) {
    final clampedScore = analysis.atsScore.clamp(0, 100);
    final scoreColor = AppColors.scoreColorFor(
      Theme.of(context).brightness,
      clampedScore.toDouble(),
    );

    return Semantics(
      button: true,
      label: '${analysis.resumeFileName}, ATS score $clampedScore out of 100',
      hint: 'Double tap to open the analysis',
      child: Card(
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
        child: InkWell(
          onTap: () {
            context.read<AiResumeBloc>().add(
              LoadResumeAnalysis(analysis.resumeId),
            );
            context.push(
              '${AppConstants.aiHubRoute}/resume/${analysis.resumeId}/analysis',
            );
          },
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Semantics(
                  label: 'ATS score $clampedScore out of 100',
                  child: SizedBox(
                    width: 52,
                    height: 52,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        CircularProgressIndicator(
                          value: clampedScore / 100,
                          strokeWidth: 4,
                          backgroundColor: Theme.of(context).dividerColor,
                          valueColor: AlwaysStoppedAnimation(scoreColor),
                          strokeCap: StrokeCap.round,
                        ),
                        Text(
                          '$clampedScore',
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                            color: scoreColor,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        analysis.resumeFileName,
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 15,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${analysis.strengths.length} strengths, ${analysis.weaknesses.length} weaknesses',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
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
                Text(
                  DateFormat('MMM dd, yyyy').format(analysis.createdAt),
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(
                      context,
                    ).colorScheme.onSurface.withValues(alpha: 0.65),
                  ),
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

class _AnalysesShimmer extends StatelessWidget {
  const _AnalysesShimmer();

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
