import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';

class JobAnalysisScreen extends StatefulWidget {
  const JobAnalysisScreen({super.key});

  @override
  State<JobAnalysisScreen> createState() => _JobAnalysisScreenState();
}

class _JobAnalysisScreenState extends State<JobAnalysisScreen> {
  final _descriptionController = TextEditingController();
  JobAnalysis? _lastAnalysis;
  // Set when the user tries to analyze with too little text, so the button no
  // longer fails silently on an empty or trivially short paste.
  String? _inputError;
  static const int _minDescriptionLength = 40;
  static const int _maxDescriptionLength = 20000;

  @override
  void initState() {
    super.initState();
    context.read<JobBloc>().add(const LoadJobs());
  }

  @override
  void dispose() {
    _descriptionController.dispose();
    super.dispose();
  }

  void _analyze() {
    if (context.read<AiJobBloc>().state is AiJobAnalyzing) return;
    FocusScope.of(context).unfocus();
    final text = _descriptionController.text.trim();
    if (text.length < _minDescriptionLength) {
      setState(() {
        _inputError = text.isEmpty
            ? 'Paste a job description to analyze'
            : 'Add a little more detail (at least $_minDescriptionLength '
                'characters)';
      });
      return;
    }
    if (text.length > _maxDescriptionLength) {
      setState(() {
        _inputError =
            'Keep the description under $_maxDescriptionLength characters';
      });
      return;
    }
    setState(() => _inputError = null);
    context.read<AiJobBloc>().add(AnalyzeJobDescription(text));
  }

  int _wordCount(String text) =>
      text.trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).length;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Analyze Job Description')),
      body: BlocBuilder<AiJobBloc, AiJobState>(
        builder: (context, state) {
          return switch (state) {
            AiJobInitial() => _buildInputForm(theme, null),
            AiJobAnalyzing() => _buildInputForm(theme, null, isAnalyzing: true),
            AiJobLoaded(:final analysis) => _buildInputForm(
              theme,
              _lastAnalysis = analysis,
            ),
            // The list state can briefly win when this screen shares a bloc;
            // keep the form usable instead of blanking the page.
            AiJobAnalysesLoaded() => _buildInputForm(theme, _lastAnalysis),
            // Keep the form on screen so the pasted description and its
            // validation state survive a failed analysis.
            AiJobError(:final message) => _buildInputForm(
              theme,
              _lastAnalysis,
              errorBanner: message,
            ),
          };
        },
      ),
      bottomNavigationBar: _buildBottomBar(),
    );
  }

  Widget _buildAnalyzingBanner() {
    final theme = Theme.of(context);
    final color = theme.colorScheme.primary;
    return Card(
      margin: EdgeInsets.zero,
      color: color.withValues(alpha: 0.06),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            SizedBox(
              width: 18,
              height: 18,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: color,
              ),
            ),
            const SizedBox(width: 12),
            Semantics(
              liveRegion: true,
              child: Text(
                'Analyzing job description...',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: color,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildErrorBanner(String message) {
    final theme = Theme.of(context);
    final color = theme.colorScheme.error;
    return Card(
      margin: EdgeInsets.zero,
      color: color.withValues(alpha: 0.08),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            Icon(Icons.error_outline, color: color, size: 20),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(
                liveRegion: true,
                child: Text(
                  message,
                  style: theme.textTheme.bodySmall?.copyWith(color: color),
                ),
              ),
            ),
            TextButton.icon(
              onPressed: _analyze,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBottomBar() {
    return BlocBuilder<AiJobBloc, AiJobState>(
      builder: (context, state) {
        final theme = Theme.of(context);
        final isLoading = state is AiJobAnalyzing;
        final length = _descriptionController.text.trim().length;
        // Over-long descriptions are rejected server-side, so disable the
        // button instead of letting the user burn a request that will fail.
        final canAnalyze =
            length >= _minDescriptionLength && length <= _maxDescriptionLength;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ElevatedButton.icon(
                  onPressed: canAnalyze && !isLoading ? _analyze : null,
                  icon: isLoading
                      ? SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: theme.colorScheme.onPrimary,
                          ),
                        )
                      : const Icon(Icons.auto_awesome, size: 20),
                  label: Text(isLoading ? 'Analyzing...' : 'Analyze'),
                ),
                if (!isLoading && !canAnalyze) ...[
                  const SizedBox(height: 8),
                  Text(
                    length > _maxDescriptionLength
                        ? 'Keep the description under '
                              '$_maxDescriptionLength characters'
                        : length == 0
                        ? 'Paste a job description to analyze'
                        : 'Add at least $_minDescriptionLength characters '
                              'to analyze',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurface.withValues(alpha: 0.6),
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildInputForm(
    ThemeData theme,
    JobAnalysis? analysis, {
    bool isAnalyzing = false,
    String? errorBanner,
  }) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        if (errorBanner != null) ...[
          _buildErrorBanner(errorBanner),
          const SizedBox(height: 12),
        ],
        Text(
          'Paste a job description below to analyze its requirements and get a compatibility assessment.',
          style: theme.textTheme.bodyMedium?.copyWith(
            color: Theme.of(
              context,
            ).colorScheme.onSurface.withValues(alpha: 0.65),
          ),
        ),
        const SizedBox(height: 20),
        BlocBuilder<JobBloc, JobState>(
          builder: (context, jobState) {
            final jobs = jobState.maybeWhen(
              jobsLoaded: (list) => list,
              orElse: () => <JobApplication>[],
            );
            if (jobs.isEmpty) return const SizedBox.shrink();
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Link to Saved Job',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
                const SizedBox(height: 8),
                DropdownButtonFormField<JobApplication>(
                  decoration: const InputDecoration(
                    prefixIcon: Icon(Icons.work_outline),
                    hintText: 'Select a saved job...',
                  ),
                  items: jobs
                      .map(
                        (j) => DropdownMenuItem(
                          value: j,
                          child: Text(
                            '${j.companyName} - ${j.role}',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      )
                      .toList(),
                  onChanged: (job) {
                    if (job != null) {
                      _descriptionController.text =
                          'Job Title: ${job.role}\nCompany: ${job.companyName}\n\n';
                      setState(() => _inputError = null);
                    }
                  },
                ),
                const SizedBox(height: 20),
              ],
            );
          },
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Job Description',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            if (_descriptionController.text.isNotEmpty)
              Flexible(
                child: Text(
                  '${_wordCount(_descriptionController.text)} words · '
                  '${_descriptionController.text.length}/$_maxDescriptionLength',
                  textAlign: TextAlign.end,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _descriptionController,
          maxLines: 10,
          // Mirrors the backend limit so oversized pastes are rejected before
          // the request is sent.
          maxLength: _maxDescriptionLength,
          onChanged: (_) => setState(() {
            // Clear a stale error as soon as the user starts fixing the input.
            if (_inputError != null) _inputError = null;
          }),
          buildCounter:
              (
                context, {
                required currentLength,
                required isFocused,
                maxLength,
              }) => null,
          decoration: InputDecoration(
            hintText: 'Paste the full job description here...',
            alignLabelWithHint: true,
            errorText: _inputError,
            errorMaxLines: 2,
          ),
        ),
        if (isAnalyzing) ...[
          const SizedBox(height: 24),
          _buildAnalyzingBanner(),
        ],
        if (analysis != null && !isAnalyzing) ...[
          const SizedBox(height: 24),
          _buildResults(theme, analysis),
        ],
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _buildResults(ThemeData theme, JobAnalysis analysis) {
    return AnimatedSize(
      duration: const Duration(milliseconds: 400),
      curve: Curves.easeInOut,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (analysis.matchScore > 0) ...[
            Center(child: _buildMatchScore(analysis.matchScore)),
            const SizedBox(height: 24),
          ],
          _buildSectionHeader(theme, 'Required Skills', Icons.checklist),
          const SizedBox(height: 10),
          _buildSkillChips(
            analysis.requiredSkills,
            backgroundColor: AppColors.primary.withValues(alpha: 0.08),
            avatar: const Icon(
              Icons.check_circle,
              size: 16,
              color: AppColors.primary,
            ),
          ),
          if (analysis.preferredSkills.isNotEmpty) ...[
            const SizedBox(height: 24),
            _buildSectionHeader(theme, 'Preferred Skills', Icons.star_outline),
            const SizedBox(height: 10),
            _buildSkillChips(
              analysis.preferredSkills,
              backgroundColor: Colors.transparent,
              borderColor: AppColors.secondary.withValues(alpha: 0.5),
            ),
          ],
          if (analysis.missingSkills.isNotEmpty) ...[
            const SizedBox(height: 24),
            _buildSectionHeader(
              theme,
              'Missing Skills',
              Icons.highlight_off_outlined,
            ),
            const SizedBox(height: 10),
            _buildSkillChips(
              analysis.missingSkills,
              backgroundColor: AppColors.error.withValues(alpha: 0.1),
              avatar: const Icon(
                Icons.warning_amber,
                size: 16,
                color: AppColors.error,
              ),
            ),
          ],
          if (analysis.experienceRequired.isNotEmpty) ...[
            const SizedBox(height: 24),
            _buildSectionHeader(
              theme,
              'Experience Required',
              Icons.business_center,
            ),
            const SizedBox(height: 10),
            Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(8),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Icon(
                        Icons.business_center,
                        color: AppColors.primary,
                        size: 20,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        analysis.experienceRequired,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          height: 1.5,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
          if (analysis.recommendations.isNotEmpty) ...[
            const SizedBox(height: 24),
            _buildSectionHeader(
              theme,
              'Recommended Changes',
              Icons.tips_and_updates_outlined,
            ),
            const SizedBox(height: 10),
            ...analysis.recommendations.asMap().entries.map(
              (entry) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 24,
                      height: 24,
                      decoration: BoxDecoration(
                        color: AppColors.warning.withValues(alpha: 0.1),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Center(
                        child: Text(
                          '${entry.key + 1}',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.bold,
                            color: AppColors.warning,
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(
                        entry.value,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          height: 1.5,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildSkillChips(
    List<String> skills, {
    required Color backgroundColor,
    Color? borderColor,
    Widget? avatar,
  }) {
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: skills
          .map(
            (s) => Chip(
              avatar: avatar,
              label: Text(
                s,
                style: const TextStyle(fontSize: 13),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              backgroundColor: backgroundColor,
              side: borderColor == null
                  ? BorderSide.none
                  : BorderSide(color: borderColor),
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
            ),
          )
          .toList(),
    );
  }

  Widget _buildSectionHeader(ThemeData theme, String title, IconData icon) {
    return Row(
      children: [
        Icon(icon, size: 20, color: theme.colorScheme.primary),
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

  Widget _buildMatchScore(double score) {
    final theme = Theme.of(context);
    final clamped = score.isFinite ? score.clamp(0, 100).toDouble() : 0.0;
    final color = AppColors.scoreColorFor(theme.brightness, clamped);
    return Semantics(
      label: 'Job match score: ${clamped.round()} out of 100',
      excludeSemantics: true,
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: clamped / 100),
        duration: const Duration(milliseconds: 1200),
        curve: Curves.easeOutCubic,
        builder: (context, value, child) {
          return Column(
            children: [
              SizedBox(
                width: 140,
                height: 140,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    SizedBox(
                      width: 140,
                      height: 140,
                      child: CircularProgressIndicator(
                        value: value,
                        strokeWidth: 12,
                        backgroundColor: Theme.of(context).dividerColor,
                        valueColor: AlwaysStoppedAnimation(color),
                        strokeCap: StrokeCap.round,
                      ),
                    ),
                    Text(
                      '${(value * 100).round()}%',
                      style: Theme.of(context).textTheme.headlineLarge
                          ?.copyWith(fontWeight: FontWeight.bold, color: color),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Match Score',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                  fontWeight: FontWeight.w500,
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
