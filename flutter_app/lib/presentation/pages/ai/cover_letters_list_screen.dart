import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_event.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_state.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class CoverLettersListScreen extends StatefulWidget {
  const CoverLettersListScreen({super.key});

  @override
  State<CoverLettersListScreen> createState() => _CoverLettersListScreenState();
}

class _CoverLettersListScreenState extends State<CoverLettersListScreen> {
  List<CoverLetter>? _cachedLetters;
  String _selectedToneFilter = 'All';

  @override
  void initState() {
    super.initState();
    context.read<CoverLetterBloc>().add(const LoadCoverLetters());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Cover Letters')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push(AppConstants.aiCoverLetterRoute),
        tooltip: 'Create a new AI cover letter',
        icon: const Icon(Icons.add),
        label: const Text('New Cover Letter'),
      ),
      // No listener here: loading an existing letter already navigates from
      // the card's onTap, and the generation flow owns its own result screen.
      // Pushing again on CoverLetterLoaded duplicated the route.
      body: BlocBuilder<CoverLetterBloc, CoverLetterState>(
        builder: (context, state) {
          return RefreshIndicator(
            onRefresh: () async {
              final bloc = context.read<CoverLetterBloc>();
              // Subscribe before dispatching so a fast emission cannot be
              // missed, then bound the wait so the spinner cannot hang.
              final terminal = bloc.stream
                  .firstWhere(
                    (s) => s is CoverLettersLoaded || s is CoverLetterError,
                  )
                  .timeout(const Duration(seconds: 30));
              bloc.add(const LoadCoverLetters());
              try {
                await terminal;
              } on TimeoutException {
                return;
              }
            },
            child: switch (state) {
              CoverLetterInitial() =>
                _cachedLetters != null
                    ? _buildList(_cachedLetters!)
                    : const _CoverLettersShimmer(),
              CoverLetterGenerating() =>
                _cachedLetters != null
                    ? _buildList(_cachedLetters!)
                    : const _CoverLettersShimmer(),
              CoverLettersLoaded(:final coverLetters) => _buildList(
                _cachedLetters = coverLetters,
              ),
              CoverLetterLoaded() =>
                _cachedLetters != null
                    ? _buildList(_cachedLetters!)
                    : const _CoverLettersShimmer(),
              CoverLetterError(:final message) =>
                _cachedLetters != null
                    ? _buildList(_cachedLetters!, errorBanner: message)
                    : ErrorDisplay(
                        message: message,
                        onRetry: () => context.read<CoverLetterBloc>().add(
                          const LoadCoverLetters(),
                        ),
                      ),
            },
          );
        },
      ),
    );
  }

  Widget _buildErrorBanner(String message) {
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 0),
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
              onPressed: () =>
                  context.read<CoverLetterBloc>().add(const LoadCoverLetters()),
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildList(List<CoverLetter> letters, {String? errorBanner}) {
    if (letters.isEmpty) {
      return Column(
        children: [
          if (errorBanner != null) _buildErrorBanner(errorBanner),
          Expanded(
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.symmetric(
                vertical: MediaQuery.sizeOf(context).height * 0.08,
              ),
              children: [
                EmptyState(
                  icon: Icons.mark_email_unread_outlined,
                  message: 'No AI Cover Letters Found',
                  subtitle:
                      'Stand out from the crowd! Generate a highly personalized cover letter tailored specifically to your resume and target job.',
                  actionLabel: 'Generate New Letter',
                  onAction: () => context.push(AppConstants.aiCoverLetterRoute),
                ),
              ],
            ),
          ),
        ],
      );
    }

    // Newest letters first regardless of API ordering, then apply the tone
    // filter on the already-sorted list so the order stays stable.
    final ordered = [...letters]
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    // Build the filter from the tones actually present so every generated
    // tone is reachable and stale selections fall back to "All".
    final tones = <String>['All'];
    for (final letter in ordered) {
      final tone = _capitalize(letter.tone.trim());
      if (tone.isNotEmpty && !tones.contains(tone)) tones.add(tone);
    }
    final activeFilter = tones.contains(_selectedToneFilter)
        ? _selectedToneFilter
        : 'All';
    final filtered = activeFilter == 'All'
        ? ordered
        : ordered
              .where(
                (l) => l.tone.trim().toLowerCase() == activeFilter.toLowerCase(),
              )
              .toList();

    return Column(
      children: [
        if (errorBanner != null) _buildErrorBanner(errorBanner),
        _buildStatsHeader(letters),
        _buildToneFilterChips(tones, activeFilter),
        Expanded(
          child: filtered.isEmpty
              ? _buildFilteredEmpty(activeFilter, letters.length)
              : ListView.builder(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.only(top: 4, bottom: 88),
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  semanticChildCount: filtered.length,
                  itemCount: filtered.length,
                  itemBuilder: (context, index) =>
                      _buildLetterCard(filtered[index]),
                ),
        ),
      ],
    );
  }

  Widget _buildFilteredEmpty(String toneFilter, int totalCount) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          ExcludeSemantics(
            child: Icon(
              Icons.filter_list_off,
              size: 44,
              color: Theme.of(
                context,
              ).colorScheme.onSurface.withValues(alpha: 0.4),
            ),
          ),
          const SizedBox(height: 12),
          Semantics(
            liveRegion: true,
            child: Text(
              'No ${toneFilter.toLowerCase()} tone cover letters',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            totalCount == 1
                ? '1 letter is available in another tone'
                : '$totalCount letters are available in other tones',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: Theme.of(
                context,
              ).colorScheme.onSurface.withValues(alpha: 0.4),
              fontSize: 12,
            ),
          ),
          TextButton(
            onPressed: () => setState(() => _selectedToneFilter = 'All'),
            child: const Text('Reset Filter'),
          ),
        ],
      ),
    );
  }

  Widget _buildStatsHeader(List<CoverLetter> letters) {
    final completedCount = letters.where((l) => l.status == 'COMPLETED').length;
    final toneMap = <String, int>{};
    for (final l in letters) {
      final tone = l.tone.trim().toLowerCase();
      if (tone.isEmpty) continue;
      toneMap[tone] = (toneMap[tone] ?? 0) + 1;
    }
    String topTone = 'None';
    int maxToneCount = 0;
    toneMap.forEach((tone, count) {
      if (count > maxToneCount) {
        maxToneCount = count;
        topTone = _capitalize(tone);
      }
    });

    return Container(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: [
            AppColors.primary.withValues(alpha: 0.1),
            AppColors.secondary.withValues(alpha: 0.05),
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.primary.withValues(alpha: 0.2)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppColors.primary.withValues(alpha: 0.15),
              shape: BoxShape.circle,
            ),
            child: const Icon(
              Icons.auto_awesome,
              color: AppColors.primary,
              size: 22,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'AI Cover Letter Vault',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.success.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        '$completedCount/${letters.length} Ready',
                        style: const TextStyle(
                          color: AppColors.success,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Top Tone: $topTone  •  Tailored for targeted job applications',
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
        ],
      ),
    );
  }

  Widget _buildToneFilterChips(List<String> tones, String activeFilter) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Row(
        children: tones.map((tone) {
          final isSelected = activeFilter == tone;
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(tone),
              selected: isSelected,
              onSelected: (selected) {
                if (selected) {
                  setState(() => _selectedToneFilter = tone);
                }
              },
              selectedColor: AppColors.primary.withValues(alpha: 0.15),
              labelStyle: TextStyle(
                fontSize: 12,
                fontWeight: isSelected ? FontWeight.w600 : FontWeight.normal,
                color: isSelected
                    ? AppColors.primary
                    : Theme.of(
                        context,
                      ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
              side: BorderSide(
                color: isSelected
                    ? AppColors.primary
                    : Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.3),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildLetterCard(CoverLetter letter) {
    final theme = Theme.of(context);
    final toneColor = _toneColor(letter.tone);
    final toneLabel = _capitalize(letter.tone.trim());

    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Semantics(
        button: true,
        label:
            '${letter.resumeFileName.isNotEmpty ? letter.resumeFileName : 'Cover letter'}, '
            '$toneLabel tone, status: ${_statusLabel(letter.status)}',
        hint: 'Double tap to open this cover letter',
        child: InkWell(
          onTap: () {
            context.read<CoverLetterBloc>().add(LoadCoverLetter(letter.id));
            context.push(AppConstants.aiCoverLetterRoute);
          },
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                Container(
                  width: 50,
                  height: 50,
                  decoration: BoxDecoration(
                    color: toneColor.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(
                    letter.status == 'COMPLETED'
                        ? Icons.mail
                        : letter.status == 'PROCESSING'
                        ? Icons.hourglass_top
                        : Icons.error_outline,
                    color: toneColor,
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        letter.resumeFileName.isNotEmpty
                            ? letter.resumeFileName
                            : 'Cover Letter',
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '$toneLabel tone',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        letter.coverLetterText.isNotEmpty
                            ? letter.coverLetterText
                            : 'Generating...',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.65),
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    _buildStatusBadge(letter.status),
                    const SizedBox(height: 4),
                    Text(
                      DateFormat('MMM d, yyyy').format(letter.createdAt),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: Theme.of(
                          context,
                        ).colorScheme.onSurface.withValues(alpha: 0.4),
                        fontSize: 11,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Color _toneColor(String tone) {
    switch (tone.trim().toLowerCase()) {
      case 'professional':
        return AppColors.primary;
      case 'enthusiastic':
        return AppColors.warning;
      case 'formal':
        return AppColors.secondary;
      case 'casual':
        return AppColors.success;
      default:
        return AppColors.primary;
    }
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'COMPLETED':
        return AppColors.success;
      case 'PROCESSING':
        return AppColors.warning;
      default:
        return AppColors.error;
    }
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'COMPLETED':
        return 'Ready';
      case 'PROCESSING':
        return 'Generating';
      default:
        return 'Failed';
    }
  }

  String _capitalize(String s) {
    final trimmed = s.trim();
    if (trimmed.isEmpty) return '';
    final normalized = trimmed.toLowerCase();
    return normalized[0].toUpperCase() + normalized.substring(1);
  }

  Widget _buildStatusBadge(String status) {
    final color = _statusColor(status);
    final label = _statusLabel(status);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: color,
        ),
      ),
    );
  }
}

class _CoverLettersShimmer extends StatelessWidget {
  const _CoverLettersShimmer();

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.symmetric(vertical: 8),
      children: List.generate(
        4,
        (_) => const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: ShimmerPlaceholder(width: double.infinity, height: 96),
        ),
      ),
    );
  }
}
