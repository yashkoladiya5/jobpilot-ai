import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/match_result.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_state.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class MatchingScreen extends StatefulWidget {
  const MatchingScreen({super.key});

  @override
  State<MatchingScreen> createState() => _MatchingScreenState();
}

class _MatchingScreenState extends State<MatchingScreen> {
  static const int _minDescriptionLength = 30;
  static const int _maxDescriptionLength = 50000;

  final _descriptionController = TextEditingController();
  Resume? _selectedResume;
  MatchResult? _lastResult;

  @override
  void initState() {
    super.initState();
    context.read<ResumeBloc>().add(const LoadResumes());
  }

  @override
  void dispose() {
    _descriptionController.dispose();
    super.dispose();
  }

  void _showError(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: Theme.of(context).colorScheme.error,
          behavior: SnackBarBehavior.floating,
        ),
      );
  }

  void _match() {
    if (context.read<AiMatchBloc>().state is AiMatchMatching) return;
    FocusScope.of(context).unfocus();
    if (_selectedResume == null) {
      _showError('Please select a resume first.');
      return;
    }
    final description = _descriptionController.text.trim();
    if (description.length < _minDescriptionLength) {
      _showError(
        'Add a little more detail (at least $_minDescriptionLength characters) '
        'to match',
      );
      return;
    }
    if (description.length > _maxDescriptionLength) {
      _showError(
        'Keep the description under $_maxDescriptionLength characters',
      );
      return;
    }
    context.read<AiMatchBloc>().add(
      MatchResumeToJob(_selectedResume!.id, description),
    );
  }

  void _clearForm() {
    _descriptionController.clear();
    // Clearing the form must also drop the selected resume so the next match
    // cannot silently reuse the previous selection.
    setState(() {
      _lastResult = null;
      _selectedResume = null;
    });
  }

  Future<void> _copySummary(MatchResult result) async {
    final summary = StringBuffer()
      ..writeln('Resume match summary')
      ..writeln('Score: ${result.displayScore}% (${result.verdictLabel})');
    if (result.coverageLabel != null) summary.writeln(result.coverageLabel);
    if (result.matchedSkills.isNotEmpty) {
      summary.writeln('Matched skills: ${result.matchedSkills.join(', ')}');
    }
    if (result.missingSkills.isNotEmpty) {
      summary.writeln('Missing skills: ${result.missingSkills.join(', ')}');
    }
    if (result.priorityImprovements.isNotEmpty) {
      summary.writeln('Priority improvements:');
      for (final improvement in result.priorityImprovements) {
        summary.writeln('- $improvement');
      }
    }
    final messenger = ScaffoldMessenger.of(context);
    try {
      await Clipboard.setData(
        ClipboardData(text: summary.toString().trimRight()),
      );
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Match summary copied to clipboard'),
            behavior: SnackBarBehavior.floating,
          ),
        );
    } catch (_) {
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Could not copy the match summary'),
            behavior: SnackBarBehavior.floating,
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Resume Matching'),
        actions: [
          if (_lastResult != null) ...[
            IconButton(
              onPressed: () => _copySummary(_lastResult!),
              icon: const Icon(Icons.copy_all_outlined),
              tooltip: 'Copy summary',
            ),
            IconButton(
              onPressed: _clearForm,
              icon: const Icon(Icons.refresh),
              tooltip: 'Clear form',
            ),
          ],
        ],
      ),
      body: BlocBuilder<ResumeBloc, ResumeState>(
        builder: (context, resumeState) {
          final resumes = resumeState.maybeWhen(
            resumesLoaded: (r) => r,
            orElse: () => <Resume>[],
          );

          return BlocConsumer<AiMatchBloc, AiMatchState>(
            listener: (context, matchState) {
              if (!mounted) return;
              if (matchState is AiMatchLoaded) {
                setState(() => _lastResult = matchState.result);
              }
              if (matchState is AiMatchError) {
                // Keep the form on screen so the user's input is not lost.
                ScaffoldMessenger.of(context)
                  ..hideCurrentSnackBar()
                  ..showSnackBar(
                    SnackBar(
                      content: Text(matchState.message),
                      backgroundColor: theme.colorScheme.error,
                      behavior: SnackBarBehavior.floating,
                    ),
                  );
              }
            },
            builder: (context, matchState) {
              return switch (matchState) {
                AiMatchInitial() => _buildForm(theme, resumes),
                AiMatchError(:final message) => _buildForm(
                  theme,
                  resumes,
                  errorMessage: message,
                ),
                AiMatchMatching() => const _MatchingShimmer(),
                AiMatchLoaded(:final result) => _buildForm(
                  theme,
                  resumes,
                  result: result,
                ),
              };
            },
          );
        },
      ),
      bottomNavigationBar: _buildBottomBar(),
    );
  }

  Widget _buildBottomBar() {
    return BlocBuilder<AiMatchBloc, AiMatchState>(
      builder: (context, state) {
        final isLoading = state is AiMatchMatching;
        final hasResult = state is AiMatchLoaded;
        final canMatch =
            _selectedResume != null &&
            _descriptionController.text.trim().length >= 30;

        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              children: [
                if (hasResult)
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _clearForm,
                      icon: const Icon(Icons.refresh, size: 20),
                      label: const Text('Match Another'),
                    ),
                  )
                else
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: canMatch && !isLoading ? _match : null,
                      icon: isLoading
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.compare_arrows, size: 20),
                      label: Text(isLoading ? 'Matching...' : 'Match'),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildForm(
    ThemeData theme,
    List<Resume> resumes, {
    MatchResult? result,
    String? errorMessage,
  }) {
    // Re-resolve the selection against the current list: a background refresh
    // can remove the previously selected resume, which would make the
    // dropdown value invalid and assert.
    if (resumes.isEmpty) {
      _selectedResume = null;
    } else {
      _selectedResume = resumes.firstWhere(
        (r) => r.id == _selectedResume?.id,
        orElse: () => resumes.firstWhere(
          (r) => r.isPrimary == true,
          orElse: () => resumes.first,
        ),
      );
    }
    if (result != null) _lastResult = result;

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(24),
      children: [
        if (errorMessage != null) ...[
          _buildErrorBanner(theme, errorMessage),
          const SizedBox(height: 16),
        ],
        if (resumes.isEmpty) ...[
          _buildNoResumesNotice(theme),
          const SizedBox(height: 16),
        ],
        Text(
          'Select a resume and paste a job description to check compatibility.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: Theme.of(
              context,
            ).colorScheme.onSurface.withValues(alpha: 0.65),
          ),
        ),
        const SizedBox(height: 20),
        Text(
          'Select Resume',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<Resume>(
          initialValue: _selectedResume,
          decoration: const InputDecoration(
            prefixIcon: Icon(Icons.description),
          ),
          hint: resumes.isEmpty ? const Text('No resumes available') : null,
          items: resumes.map((r) {
            return DropdownMenuItem(
              value: r,
              child: Text(r.fileName, overflow: TextOverflow.ellipsis),
            );
          }).toList(),
          onChanged: resumes.isEmpty
              ? null
              : (r) => setState(() => _selectedResume = r),
        ),
        const SizedBox(height: 20),
        Text(
          'Job Description',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _descriptionController,
          maxLines: 8,
          maxLength: 20000,
          onChanged: (_) => setState(() {}),
          buildCounter:
              (
                context, {
                required currentLength,
                required isFocused,
                maxLength,
              }) => null,
          decoration: const InputDecoration(
            hintText: 'Paste the full job description here...',
            alignLabelWithHint: true,
          ),
        ),
        if (_lastResult != null) ...[
          const SizedBox(height: 24),
          _buildResults(theme, _lastResult!),
        ],
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _buildResults(ThemeData theme, MatchResult result) {
    final scoreColor = AppColors.scoreColorFor(
      theme.brightness,
      result.displayScore.toDouble(),
    );
    final successColor = _successColor(theme);
    final warningColor = _warningColor(theme);
    final errorColor = _errorColor(theme);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Center(
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: result.displayScore / 100),
            duration: const Duration(milliseconds: 1200),
            curve: Curves.easeOutCubic,
            builder: (context, value, child) {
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
                            valueColor: AlwaysStoppedAnimation(scoreColor),
                            strokeCap: StrokeCap.round,
                          ),
                        ),
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Semantics(
                              label:
                                  'Match score ${result.displayScore} percent, ${result.verdictLabel}',
                              excludeSemantics: true,
                              child: Text(
                                '${result.displayScore}%',
                                style: theme.textTheme.displaySmall?.copyWith(
                                  fontWeight: FontWeight.bold,
                                  color: scoreColor,
                                ),
                              ),
                            ),
                            const SizedBox(height: 4),
                            if (result.coverageLabel != null) ...[
                              Text(
                                result.coverageLabel!,
                                textAlign: TextAlign.center,
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: theme.colorScheme.onSurface
                                      .withValues(alpha: 0.55),
                                ),
                              ),
                              const SizedBox(height: 2),
                            ],
                            Text(
                              'Match Score',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: Theme.of(
                                  context,
                                ).colorScheme.onSurface.withValues(alpha: 0.65),
                                fontWeight: FontWeight.w500,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
        ),
        const SizedBox(height: 28),
        if (result.matchedSkills.isNotEmpty) ...[
          _buildSectionHeader(
            theme,
            'Matched Skills',
            Icons.check_circle_outline,
            successColor,
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: result.matchedSkills
                .map(
                  (s) => Chip(
                    avatar: Icon(
                      Icons.check_circle,
                      size: 18,
                      color: successColor,
                    ),
                    label: Text(
                      s,
                      style: const TextStyle(fontSize: 13),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    backgroundColor: successColor.withValues(alpha: 0.1),
                    side: BorderSide.none,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 4,
                      vertical: 2,
                    ),
                  ),
                )
                .toList(),
          ),
        ],
        if (result.missingSkills.isNotEmpty) ...[
          const SizedBox(height: 24),
          _buildSectionHeader(
            theme,
            'Missing Skills',
            Icons.highlight_off_outlined,
            errorColor,
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: result.missingSkills
                .map(
                  (s) => Chip(
                    avatar: Icon(
                      Icons.warning_amber,
                      size: 18,
                      color: errorColor,
                    ),
                    label: Text(
                      s,
                      style: const TextStyle(fontSize: 13),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    backgroundColor: errorColor.withValues(alpha: 0.1),
                    side: BorderSide.none,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 4,
                      vertical: 2,
                    ),
                  ),
                )
                .toList(),
          ),
        ],
        if (result.priorityImprovements.isNotEmpty) ...[
          const SizedBox(height: 24),
          _buildSectionHeader(
            theme,
            'Priority Improvements',
            Icons.priority_high_outlined,
            warningColor,
          ),
          const SizedBox(height: 10),
          ...result.priorityImprovements.asMap().entries.map(
            (entry) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(
                      color: warningColor.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Icon(
                      Icons.priority_high,
                      size: 16,
                      color: warningColor,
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
            ),
          ),
        ],
        if (result.interviewRiskAreas.isNotEmpty) ...[
          const SizedBox(height: 24),
          _buildSectionHeader(
            theme,
            'Interview Risk Areas',
            Icons.warning_amber_outlined,
            warningColor,
          ),
          const SizedBox(height: 10),
          ...result.interviewRiskAreas.map(
            (r) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Card(
                margin: EdgeInsets.zero,
                color: warningColor.withValues(alpha: 0.04),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: BorderSide(
                    color: warningColor.withValues(alpha: 0.15),
                  ),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        Icons.warning_amber,
                        size: 20,
                        color: warningColor,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          r,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            height: 1.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _buildErrorBanner(ThemeData theme, String message) {
    return Card(
      margin: EdgeInsets.zero,
      color: theme.colorScheme.error.withValues(alpha: 0.08),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Icon(
              Icons.error_outline,
              color: theme.colorScheme.error,
              size: 20,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                liveRegion: true,
                child: Text(
                  message,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.error,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNoResumesNotice(ThemeData theme) {
    final color = _warningColor(theme);
    return Card(
      margin: EdgeInsets.zero,
      color: color.withValues(alpha: 0.08),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Icon(Icons.description_outlined, color: color, size: 20),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'No resumes found. Upload a resume before running a match.',
                style: theme.textTheme.bodySmall,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Color _successColor(ThemeData theme) => theme.brightness == Brightness.dark
      ? AppColors.darkSuccess
      : AppColors.successStrong;

  Color _warningColor(ThemeData theme) => theme.brightness == Brightness.dark
      ? AppColors.darkWarning
      : AppColors.warningStrong;

  Color _errorColor(ThemeData theme) => theme.brightness == Brightness.dark
      ? AppColors.errorLight
      : AppColors.error;

  Widget _buildSectionHeader(
    ThemeData theme,
    String title,
    IconData icon,
    Color color,
  ) {
    return Row(
      children: [
        Icon(icon, size: 20, color: color),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      ],
    );
  }
}

class _MatchingShimmer extends StatelessWidget {
  const _MatchingShimmer();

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
        const SizedBox(height: 32),
        ...List.generate(
          5,
          (_) => const Padding(
            padding: EdgeInsets.only(bottom: 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ShimmerPlaceholder(width: 160, height: 18, borderRadius: 4),
                SizedBox(height: 12),
                ShimmerPlaceholder(width: double.infinity, height: 60),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
