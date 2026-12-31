import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_event.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_state.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_state.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

enum CoverLetterTone {
  professional('Professional', 'professional'),
  enthusiastic('Enthusiastic', 'enthusiastic'),
  confident('Confident', 'confident'),
  humorous('Humorous', 'humorous'),
  formal('Formal', 'formal');

  const CoverLetterTone(this.label, this.value);
  final String label;
  final String value;
}

class CoverLetterScreen extends StatefulWidget {
  const CoverLetterScreen({super.key});

  @override
  State<CoverLetterScreen> createState() => _CoverLetterScreenState();
}

class _CoverLetterScreenState extends State<CoverLetterScreen> {
  static const int _maxDescriptionLength = 20000;
  final _descriptionController = TextEditingController();
  final _jobUrlController = TextEditingController();
  Resume? _selectedResume;
  CoverLetterTone _selectedTone = CoverLetterTone.professional;
  String? _generatedText;

  @override
  void initState() {
    super.initState();
    context.read<ResumeBloc>().add(const LoadResumes());
  }

  @override
  void dispose() {
    _descriptionController.dispose();
    _jobUrlController.dispose();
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

  void _generate() {
    if (context.read<CoverLetterBloc>().state is CoverLetterGenerating) {
      return;
    }
    FocusScope.of(context).unfocus();
    if (_selectedResume == null) {
      _showError('Please select a resume first.');
      return;
    }

    if (_descriptionController.text.trim().isEmpty) {
      _showError('Please provide a job description.');
      return;
    }

    if (_selectedResume != null &&
        _descriptionController.text.trim().isNotEmpty) {
      // The optional URL is context for the model, not a database job id.
      // Passing it as `jobId` used to send a URL where an owned application id
      // is required, which either failed the FK check or linked the wrong row.
      final description = _descriptionController.text.trim();
      final jobUrl = _jobUrlController.text.trim();
      final enrichedDescription = jobUrl.isEmpty
          ? description
          : '$description\n\nJob posting URL: $jobUrl';
      context.read<CoverLetterBloc>().add(
        GenerateCoverLetter(
          _selectedResume!.id,
          enrichedDescription,
          tone: _selectedTone.value,
        ),
      );
    }
  }

  /// Keeps the dropdown value in sync with the latest resume list so a
  /// deleted/refreshed resume never leaves a stale selection that the
  /// dropdown cannot render.
  void _syncSelectedResume(List<Resume> resumes) {
    final selected = _selectedResume;
    if (selected != null) {
      for (final resume in resumes) {
        if (resume.id == selected.id) {
          _selectedResume = resume;
          return;
        }
      }
    }
    _selectedResume = resumes.isNotEmpty ? resumes.first : null;
  }

  void _clearForm() {
    _descriptionController.clear();
    _jobUrlController.clear();
    setState(() {
      _generatedText = null;
      _selectedTone = CoverLetterTone.professional;
    });
  }

  Future<void> _copyToClipboard(String text) async {
    try {
      await Clipboard.setData(ClipboardData(text: text));
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Cover letter copied to clipboard'),
            behavior: SnackBarBehavior.floating,
          ),
        );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(
            content: Text('Could not copy the cover letter'),
            behavior: SnackBarBehavior.floating,
          ),
        );
    }
  }

  void _shareText(String text) {
    // System share is not yet wired up; reuse the clipboard copy so the
    // action behaves consistently instead of duplicating the copy logic.
    _copyToClipboard(text);
  }

  List<String> _extractHighlights(String text) {
    final highlights = <String>[];
    final lines = text.split('\n');
    for (final line in lines) {
      final trimmed = line.trim();
      if (trimmed.startsWith('•') ||
          trimmed.startsWith('-') ||
          trimmed.startsWith('*')) {
        final cleaned = trimmed.replaceFirst(RegExp(r'^[\s•\-\*]+'), '');
        if (cleaned.length > 10 && cleaned.length < 120) {
          highlights.add(cleaned);
        }
      }
    }
    return highlights.take(6).toList();
  }

  int _wordCount(String text) {
    return text.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).length;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Cover Letter Generator'),
        actions: [
          if (_generatedText != null) ...[
            IconButton(
              onPressed: () => _copyToClipboard(_generatedText!),
              icon: const Icon(Icons.copy_all_outlined),
              tooltip: 'Copy cover letter',
            ),
            IconButton(
              onPressed: _clearForm,
              icon: const Icon(Icons.refresh),
              tooltip: 'Generate new',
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

          return BlocConsumer<CoverLetterBloc, CoverLetterState>(
            listener: (context, state) {
              if (!mounted) return;
              if (state is CoverLetterLoaded) {
                setState(
                  () => _generatedText = state.coverLetter.coverLetterText,
                );
              }
            },
            builder: (context, state) {
              return switch (state) {
                CoverLetterInitial() => _buildForm(theme, resumes),
                CoverLetterGenerating() => const _CoverLetterShimmer(),
                CoverLetterLoaded(:final coverLetter) => _buildResult(
                  theme,
                  resumes,
                  coverLetter.coverLetterText,
                ),
                CoverLettersLoaded() => _buildForm(theme, resumes),
                CoverLetterError(:final message) => _buildForm(
                  theme,
                  resumes,
                  errorMessage: message,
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
    return BlocBuilder<CoverLetterBloc, CoverLetterState>(
      builder: (context, state) {
        final isLoading = state is CoverLetterGenerating;
        final hasResult = state is CoverLetterLoaded;
        final canGenerate =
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
                      label: const Text('Generate Another'),
                    ),
                  )
                else ...[
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: canGenerate && !isLoading ? _generate : null,
                      icon: isLoading
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.auto_awesome, size: 20),
                      label: Text(isLoading ? 'Generating...' : 'Generate'),
                    ),
                  ),
                  if (!canGenerate) ...[
                    const SizedBox(width: 12),
                    Flexible(
                      child: Text(
                        _selectedResume == null
                            ? 'Select a resume to continue'
                            : 'Add at least 30 characters of job description',
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: Theme.of(
                            context,
                          ).colorScheme.onSurface.withValues(alpha: 0.6),
                        ),
                      ),
                    ),
                  ],
                ],
              ],
            ),
          ),
        );
      },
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
            TextButton.icon(
              onPressed: _generate,
              icon: const Icon(Icons.refresh, size: 18),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildForm(
    ThemeData theme,
    List<Resume> resumes, {
    String? generatedText,
    String? errorMessage,
  }) {
    _syncSelectedResume(resumes);

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        if (errorMessage != null) ...[
          _buildErrorBanner(theme, errorMessage),
          const SizedBox(height: 16),
        ],
        Text(
          'Select a resume and provide a job description to generate a tailored cover letter.',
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
          items: resumes.map((r) {
            return DropdownMenuItem(
              value: r,
              child: Text(r.fileName, overflow: TextOverflow.ellipsis),
            );
          }).toList(),
          onChanged: (r) => setState(() => _selectedResume = r),
        ),
        const SizedBox(height: 20),
        Text(
          'Tone',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<CoverLetterTone>(
          initialValue: _selectedTone,
          decoration: const InputDecoration(prefixIcon: Icon(Icons.tune)),
          items: CoverLetterTone.values.map((t) {
            return DropdownMenuItem(value: t, child: Text(t.label));
          }).toList(),
          onChanged: (t) {
            if (t != null) setState(() => _selectedTone = t);
          },
        ),
        const SizedBox(height: 20),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Job Description',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            Text(
              '${_descriptionController.text.length}/$_maxDescriptionLength',
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _descriptionController,
          maxLines: 8,
          maxLength: _maxDescriptionLength,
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
        const SizedBox(height: 20),
        Text(
          'Job URL (Optional)',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _jobUrlController,
          keyboardType: TextInputType.url,
          maxLength: 2048,
          buildCounter:
              (
                context, {
                required currentLength,
                required isFocused,
                maxLength,
              }) => null,
          decoration: const InputDecoration(
            prefixIcon: Icon(Icons.link),
            hintText: 'https://...',
          ),
        ),
        if (generatedText != null) ...[
          const SizedBox(height: 24),
          _buildCoverLetterResult(theme, generatedText),
        ],
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _buildResult(
    ThemeData theme,
    List<Resume> resumes,
    String coverLetterText,
  ) {
    _generatedText = coverLetterText;
    _syncSelectedResume(resumes);

    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          'Select a resume and provide a job description to generate a tailored cover letter.',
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
          items: resumes.map((r) {
            return DropdownMenuItem(
              value: r,
              child: Text(r.fileName, overflow: TextOverflow.ellipsis),
            );
          }).toList(),
          onChanged: (r) => setState(() => _selectedResume = r),
        ),
        const SizedBox(height: 20),
        Text(
          'Tone',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<CoverLetterTone>(
          initialValue: _selectedTone,
          decoration: const InputDecoration(prefixIcon: Icon(Icons.tune)),
          items: CoverLetterTone.values.map((t) {
            return DropdownMenuItem(value: t, child: Text(t.label));
          }).toList(),
          onChanged: (t) {
            if (t != null) setState(() => _selectedTone = t);
          },
        ),
        const SizedBox(height: 20),
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              'Job Description',
              style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            Text(
              '${_descriptionController.text.length}/$_maxDescriptionLength',
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _descriptionController,
          maxLines: 8,
          maxLength: _maxDescriptionLength,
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
        const SizedBox(height: 20),
        Text(
          'Job URL (Optional)',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        TextField(
          controller: _jobUrlController,
          keyboardType: TextInputType.url,
          maxLength: 2048,
          buildCounter:
              (
                context, {
                required currentLength,
                required isFocused,
                maxLength,
              }) => null,
          decoration: const InputDecoration(
            prefixIcon: Icon(Icons.link),
            hintText: 'https://...',
          ),
        ),
        const SizedBox(height: 24),
        _buildCoverLetterResult(theme, coverLetterText),
        const SizedBox(height: 24),
      ],
    );
  }

  Widget _buildCoverLetterResult(ThemeData theme, String text) {
    final highlights = _extractHighlights(text);
    final words = _wordCount(text);
    final warningColor = theme.brightness == Brightness.dark
        ? AppColors.darkWarning
        : AppColors.warningStrong;

    return AnimatedSize(
      duration: const Duration(milliseconds: 400),
      curve: Curves.easeInOut,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.auto_awesome,
                size: 22,
                color: AppColors.primary,
              ),
              const SizedBox(width: 8),
              Text(
                'Generated Cover Letter',
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.bold,
                ),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: AppColors.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Tooltip(
                  // Cover letters that run very long are often trimmed by an
                  // ATS or unread by recruiters; surface the usual target.
                  message: words > 450
                      ? 'Most strong cover letters are 250–400 words'
                      : 'Word count',
                  child: Text(
                    '$words words',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: AppColors.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Semantics(
            label: 'Cover letter saved to your vault',
            child: Row(
              children: [
                Icon(
                  Icons.cloud_done_outlined,
                  size: 14,
                  color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
                ),
                const SizedBox(width: 4),
                Text(
                  'Saved to your vault',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.55),
                  ),
                ),
              ],
            ),
          ),
          if (words > 450) ...[
            const SizedBox(height: 6),
            Text(
              'This letter is longer than most; consider trimming to ~400 '
              'words for better readability.',
              style: theme.textTheme.labelSmall?.copyWith(
                color: warningColor,
              ),
            ),
          ],
          const SizedBox(height: 12),
          Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SelectableText(
                    text,
                    style: theme.textTheme.bodyMedium?.copyWith(height: 1.7),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _copyToClipboard(text),
                          icon: const Icon(Icons.copy, size: 18),
                          label: const Text('Copy'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _shareText(text),
                          icon: const Icon(Icons.share, size: 18),
                          label: const Text('Share'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (highlights.isNotEmpty) ...[
            const SizedBox(height: 20),
            Row(
              children: [
                const Icon(Icons.stars, size: 20, color: AppColors.secondary),
                const SizedBox(width: 8),
                Text(
                  'Key Highlights',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: highlights.map((h) {
                return Chip(
                  avatar: const Icon(
                    Icons.check_circle,
                    size: 16,
                    color: AppColors.secondary,
                  ),
                  label: Text(h, style: const TextStyle(fontSize: 13)),
                  backgroundColor: AppColors.secondary.withValues(alpha: 0.08),
                  side: BorderSide.none,
                  padding: const EdgeInsets.symmetric(
                    horizontal: 4,
                    vertical: 2,
                  ),
                );
              }).toList(),
            ),
          ],
        ],
      ),
    );
  }
}

class _CoverLetterShimmer extends StatelessWidget {
  const _CoverLetterShimmer();

  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: const EdgeInsets.all(16),
      children: [
        const Center(
          child: ShimmerPlaceholder(
            width: 80,
            height: 80,
            shape: BoxShape.circle,
          ),
        ),
        const SizedBox(height: 24),
        const Center(
          child: ShimmerPlaceholder(width: 200, height: 18, borderRadius: 4),
        ),
        const SizedBox(height: 8),
        const Center(
          child: ShimmerPlaceholder(width: 140, height: 14, borderRadius: 4),
        ),
        const SizedBox(height: 32),
        ...List.generate(
          4,
          (_) => const Padding(
            padding: EdgeInsets.only(bottom: 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ShimmerPlaceholder(width: 160, height: 18, borderRadius: 4),
                SizedBox(height: 12),
                ShimmerPlaceholder(width: double.infinity, height: 60),
                SizedBox(height: 8),
                ShimmerPlaceholder(
                  width: double.infinity,
                  height: 12,
                  borderRadius: 4,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
