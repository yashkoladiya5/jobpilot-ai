import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_event.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class InterviewSessionScreen extends StatefulWidget {
  final String sessionId;

  const InterviewSessionScreen({super.key, required this.sessionId});

  @override
  State<InterviewSessionScreen> createState() => _InterviewSessionScreenState();
}

class _InterviewSessionScreenState extends State<InterviewSessionScreen>
    with WidgetsBindingObserver {
  static const int _maxAnswerLength = 2000;
  static const int _minAnswerLength = 20;

  final _answerController = TextEditingController();
  int _currentQuestionIndex = 0;
  InterviewSession? _session;

  // Real-time interview simulation timer
  Timer? _timer;
  int _elapsedSeconds = 0;
  bool _isVoiceRecording = false;
  bool _showStarGuide = false;
  bool _isSubmitting = false;
  bool _isCompleting = false;
  bool _openedResult = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    context.read<InterviewBloc>().add(LoadInterviewSession(widget.sessionId));
    _startTimer();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    _timer = null;
    _answerController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      if (_timer == null || !_timer!.isActive) _resumeTimer();
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.hidden) {
      _timer?.cancel();
      _timer = null;
    }
  }

  void _startTimer() {
    _elapsedSeconds = 0;
    _resumeTimer();
  }

  void _resumeTimer() {
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return;
      setState(() => _elapsedSeconds++);
    });
  }

  String _formatElapsedTime(int seconds) {
    final mins = (seconds ~/ 60).toString().padLeft(2, '0');
    final secs = (seconds % 60).toString().padLeft(2, '0');
    return '$mins:$secs';
  }

  void _submitAnswer() {
    final session = _session;
    if (_isSubmitting ||
        session == null ||
        _currentQuestionIndex >= session.questions.length) {
      return;
    }
    final question = session.questions[_currentQuestionIndex];
    final answer = _answerController.text.trim();
    if (answer.length < _minAnswerLength) return;

    FocusScope.of(context).unfocus();
    setState(() => _isSubmitting = true);

    // The bloc reloads the session after the server accepts the answer. Do not
    // optimistically advance here: a failed request must leave the user on the
    // same question with their text intact.
    context.read<InterviewBloc>().add(
      SubmitAnswer(widget.sessionId, question.id, answer),
    );
  }

  void _completeInterview() {
    if (_isCompleting) return;
    setState(() => _isCompleting = true);
    context.read<InterviewBloc>().add(CompleteInterview(widget.sessionId));
  }

  @override
  Widget build(BuildContext context) {
    final session = _session;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          session != null
              ? '${session.companyName} - ${session.role}'
              : 'Interview Session',
        ),
      ),
      body: BlocConsumer<InterviewBloc, InterviewState>(
        listener: (context, state) {
          if (state is InterviewSessionLoaded) {
            _isSubmitting = false;
            _isCompleting = false;
            final wasLoaded = _session != null;
            _session = state.session;
            final questions = state.session.questions;
            // On first load, resume at the first unanswered question instead
            // of restarting a partially completed session at question one.
            if (!wasLoaded && questions.isNotEmpty) {
              final firstUnanswered = questions.indexWhere(
                (q) => q.answer == null || q.answer!.trim().isEmpty,
              );
              _currentQuestionIndex = firstUnanswered == -1
                  ? questions.length - 1
                  : firstUnanswered;
            }
            final allAnswered = questions.every(
              (q) => q.answer != null && q.answer!.trim().isNotEmpty,
            );
            if (allAnswered &&
                state.session.status == 'completed' &&
                _currentQuestionIndex >= questions.length - 1) {
              context.read<InterviewBloc>().add(
                LoadInterviewResult(widget.sessionId),
              );
            }
          }
          if (state is InterviewResultLoaded && !_openedResult) {
            _openedResult = true;
            _isCompleting = false;
            context.pushReplacement('/ai/interview/result/${widget.sessionId}');
          }
          if (state is InterviewError) {
            _isSubmitting = false;
            _isCompleting = false;
          }
        },
        builder: (context, state) {
          return switch (state) {
            InterviewInitial() => const SizedBox.shrink(),
            InterviewLoading() => const _SessionShimmer(),
            InterviewSessionLoaded(:final session) => RefreshIndicator(
              onRefresh: () async {
                // Pull-to-refresh reloads the session so a stale question
                // list (e.g. after answering on another device) recovers.
                if (!context.mounted) return;
                context.read<InterviewBloc>().add(
                  LoadInterviewSession(widget.sessionId),
                );
              },
              child: _buildSessionContent(
                session,
                isSubmitting: _isSubmitting,
              ),
            ),
            InterviewAnswerSubmitting() =>
              _session != null
                  ? _buildSessionContent(_session!, isSubmitting: true)
                  : const _SessionShimmer(),
            InterviewResultLoaded() => const SizedBox.shrink(),
            InterviewSessionsLoaded() => const SizedBox.shrink(),
            InterviewGenerated() => const SizedBox.shrink(),
            InterviewError(:final message) => ErrorDisplay(
              message: message,
              onRetry: () => context.read<InterviewBloc>().add(
                LoadInterviewSession(widget.sessionId),
              ),
            ),
          };
        },
      ),
    );
  }

  Widget _buildSessionContent(
    InterviewSession session, {
    bool isSubmitting = false,
  }) {
    // No state mutation here: the BlocConsumer listener already caches
    // `_session` when InterviewSessionLoaded arrives, and assigning during
    // build would corrupt the widget tree if a stale state rebuilt.
    final theme = Theme.of(context);
    final questions = session.questions;

    if (questions.isEmpty || _currentQuestionIndex >= questions.length) {
      return _buildCompleteView();
    }

    final question = questions[_currentQuestionIndex];
    final progress = (_currentQuestionIndex + 1) / questions.length;
    final hasAnswer =
        question.answer != null && question.answer!.trim().isNotEmpty;
    final isLastQuestion = _currentQuestionIndex == questions.length - 1;
    final answerText = _answerController.text.trim();
    final answerLength = answerText.length;
    final words = answerText.isEmpty
        ? 0
        : answerText.split(RegExp(r'\s+')).where((s) => s.isNotEmpty).length;
    final isAnswerTooShort =
        answerLength > 0 && answerLength < _minAnswerLength;
    final successColor = theme.brightness == Brightness.dark
        ? AppColors.darkSuccess
        : AppColors.success;
    final accentColor = theme.brightness == Brightness.dark
        ? AppColors.secondaryLight
        : AppColors.secondary;
    final accentTextColor = theme.brightness == Brightness.dark
        ? AppColors.secondaryLight
        : AppColors.secondaryDark;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Semantics(
                    header: true,
                    child: Text(
                      'Question ${_currentQuestionIndex + 1} of ${questions.length}',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurface.withValues(
                          alpha: 0.65,
                        ),
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                  const Spacer(),
                  if (hasAnswer)
                    Semantics(
                      label: 'This question has been answered',
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: successColor.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          'Reviewed',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: successColor,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              Semantics(
                label: 'Interview progress',
                value:
                    '${(progress * 100).round()} percent, question ${_currentQuestionIndex + 1} of ${questions.length}',
                child: ExcludeSemantics(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: progress,
                      minHeight: 6,
                      backgroundColor: theme.dividerColor,
                      valueColor: AlwaysStoppedAnimation(
                        theme.colorScheme.primary,
                      ),
                    ),
                  ),
                ),
              ),
              if (isSubmitting) ...[
                const SizedBox(height: 8),
                const ClipRRect(
                  borderRadius: BorderRadius.all(Radius.circular(4)),
                  child: LinearProgressIndicator(minHeight: 2),
                ),
              ],
            ],
          ),
        ),
        Expanded(
          child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 350),
            switchInCurve: Curves.easeOut,
            switchOutCurve: Curves.easeIn,
            transitionBuilder: (child, animation) {
              return FadeTransition(
                opacity: animation,
                child: ScaleTransition(
                  scale: Tween<double>(
                    begin: 0.95,
                    end: 1.0,
                  ).animate(animation),
                  child: child,
                ),
              );
            },
            child: KeyedSubtree(
              key: ValueKey('question_$_currentQuestionIndex'),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.all(16),
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Row(
                          children: [
                            Flexible(
                              child: _buildCategoryBadge(question.category),
                            ),
                            const SizedBox(width: 8),
                            Flexible(
                              child: _buildDifficultyBadge(question.difficulty),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Semantics(
                        label: 'Elapsed time',
                        value: _formatElapsedTime(_elapsedSeconds),
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: _elapsedSeconds > 120
                                ? theme.colorScheme.error.withValues(alpha: 0.1)
                                : theme.colorScheme.primary.withValues(
                                    alpha: 0.1,
                                  ),
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.timer_outlined,
                                size: 14,
                                color: _elapsedSeconds > 120
                                    ? theme.colorScheme.error
                                    : theme.colorScheme.primary,
                              ),
                              const SizedBox(width: 4),
                              Text(
                                _formatElapsedTime(_elapsedSeconds),
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.bold,
                                  color: _elapsedSeconds > 120
                                      ? theme.colorScheme.error
                                      : theme.colorScheme.primary,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  Card(
                    margin: EdgeInsets.zero,
                    elevation: 1,
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Text(
                        question.question,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w600,
                          height: 1.4,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 20),
                  if (hasAnswer && question.answer != null) ...[
                    _buildReadOnlyAnswer(question.answer!),
                  ] else ...[
                    // Framework hint / STAR Method prompt
                    InkWell(
                      onTap: () =>
                          setState(() => _showStarGuide = !_showStarGuide),
                      borderRadius: BorderRadius.circular(8),
                      child: Tooltip(
                        message: _showStarGuide
                            ? 'Hide STAR guide'
                            : 'Show STAR guide',
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          decoration: BoxDecoration(
                            color: accentColor.withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(
                              color: accentColor.withValues(alpha: 0.2),
                            ),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                Icons.lightbulb_outline,
                                size: 16,
                                color: accentColor,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  'Interview Framework: Use STAR Method (Situation, Task, Action, Result)',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: accentTextColor,
                                  ),
                                ),
                              ),
                              Icon(
                                _showStarGuide
                                    ? Icons.expand_less
                                    : Icons.expand_more,
                                size: 16,
                                color: accentColor,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    AnimatedSize(
                      duration: const Duration(milliseconds: 200),
                      curve: Curves.easeOut,
                      alignment: Alignment.topCenter,
                      child: !_showStarGuide
                          ? const SizedBox(width: double.infinity)
                          : Semantics(
                              label: 'STAR method guide',
                              child: Padding(
                                padding: const EdgeInsets.only(top: 8),
                                child: Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Theme.of(
                                      context,
                                    ).colorScheme.surface,
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(
                                      color: Theme.of(context).dividerColor,
                                    ),
                                  ),
                                  child: const Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '• Situation: Set the context and specify the challenge.',
                                        style: TextStyle(fontSize: 12),
                                      ),
                                      SizedBox(height: 4),
                                      Text(
                                        '• Task: Describe what your responsibility was.',
                                        style: TextStyle(fontSize: 12),
                                      ),
                                      SizedBox(height: 4),
                                      Text(
                                        '• Action: Detail the specific steps you took to address it.',
                                        style: TextStyle(fontSize: 12),
                                      ),
                                      SizedBox(height: 4),
                                      Text(
                                        '• Result: Share the measurable outcomes and what you learned.',
                                        style: TextStyle(fontSize: 12),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _answerController,
                      enabled: !isSubmitting,
                      maxLines: 5,
                      maxLength: _maxAnswerLength,
                      textCapitalization: TextCapitalization.sentences,
                      buildCounter:
                          (
                            context, {
                            required currentLength,
                            required isFocused,
                            maxLength,
                          }) => null,
                      onTapOutside: (_) => FocusScope.of(context).unfocus(),
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        hintText:
                            'Type your answer here using the STAR method...',
                        alignLabelWithHint: true,
                        suffixIcon: IconButton(
                          icon: Icon(
                            _isVoiceRecording ? Icons.mic : Icons.mic_none,
                            color: _isVoiceRecording
                                ? theme.colorScheme.error
                                : theme.colorScheme.primary,
                          ),
                          tooltip: _isVoiceRecording
                              ? 'Stop recording'
                              : 'Voice simulation mode',
                          onPressed: isSubmitting
                              ? null
                              : () {
                                  setState(() {
                                    _isVoiceRecording = !_isVoiceRecording;
                                    if (_isVoiceRecording &&
                                        _answerController.text.isEmpty) {
                                      _answerController.text =
                                          'In my previous position, I led a cross-functional team to ';
                                    }
                                  });
                                },
                        ),
                      ),
                    ),
                    if (_isVoiceRecording)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Row(
                          children: [
                            Icon(
                              Icons.fiber_manual_record,
                              color: theme.colorScheme.error,
                              size: 12,
                            ),
                            const SizedBox(width: 6),
                            Text(
                              'Voice recording active... (transcribing simulation)',
                              style: TextStyle(
                                fontSize: 11,
                                color: Theme.of(
                                  context,
                                ).colorScheme.onSurface.withValues(alpha: 0.6),
                                fontStyle: FontStyle.italic,
                              ),
                            ),
                          ],
                        ),
                      ),
                    Padding(
                      padding: const EdgeInsets.only(top: 6, right: 4),
                      child: Row(
                        children: [
                          if (isAnswerTooShort)
                            Expanded(
                              child: Text(
                                'Add at least $_minAnswerLength characters',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: theme.colorScheme.error,
                                ),
                              ),
                            )
                          else if (words > 0 && words < 40)
                            // Nudge toward a substantive answer: interview
                            // feedback is noticeably better past ~40 words.
                            Expanded(
                              child: Text(
                                'Aim for 40+ words for stronger feedback',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: theme.colorScheme.onSurface.withValues(
                                    alpha: 0.7,
                                  ),
                                ),
                              ),
                            )
                          else
                            const Spacer(),
                          Text(
                            '$words words · $answerLength/$_maxAnswerLength',
                            semanticsLabel:
                                '$words words, $answerLength of $_maxAnswerLength characters',
                            style: TextStyle(
                              fontSize: 11,
                              color: theme.colorScheme.onSurface.withValues(
                                alpha: isAnswerTooShort ? 0.8 : 0.55,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  if (hasAnswer &&
                      question.feedback != null &&
                      question.feedback!.trim().isNotEmpty) ...[
                    const SizedBox(height: 16),
                    _buildFeedbackCard(question.feedback!.trim()),
                  ],
                  if (hasAnswer && isLastQuestion) ...[
                    const SizedBox(height: 20),
                    ElevatedButton.icon(
                      onPressed: _isCompleting ? null : _completeInterview,
                      icon: const Icon(Icons.checklist),
                      label: const Text('Complete Interview'),
                    ),
                  ],
                  const SizedBox(height: 24),
                ],
              ),
            ),
          ),
        ),
        if (!hasAnswer)
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: ElevatedButton(
                onPressed:
                    isSubmitting ||
                        _isSubmitting ||
                        answerLength < _minAnswerLength
                    ? null
                    : _submitAnswer,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (isSubmitting) ...[
                      SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: theme.colorScheme.onPrimary,
                        ),
                      ),
                      const SizedBox(width: 8),
                    ],
                    Text(isSubmitting ? 'Submitting...' : 'Submit Answer'),
                  ],
                ),
              ),
            ),
          ),
        if (hasAnswer)
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  if (_currentQuestionIndex > 0)
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () {
                          setState(() {
                            _currentQuestionIndex--;
                            _answerController.clear();
                          });
                        },
                        icon: const Icon(Icons.arrow_back),
                        label: const Text('Previous'),
                      ),
                    ),
                  if (_currentQuestionIndex > 0) const SizedBox(width: 12),
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: _currentQuestionIndex < questions.length - 1
                          ? () {
                              setState(() {
                                _currentQuestionIndex++;
                                _answerController.clear();
                              });
                            }
                          : (_isCompleting ? null : _completeInterview),
                      icon: Icon(
                        _currentQuestionIndex < questions.length - 1
                            ? Icons.arrow_forward
                            : Icons.checklist,
                      ),
                      label: Text(
                        _currentQuestionIndex < questions.length - 1
                            ? 'Next'
                            : 'Complete',
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildCompleteView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              Icons.check_circle_rounded,
              size: 96,
              color: Theme.of(context).brightness == Brightness.dark
                  ? AppColors.darkSuccess
                  : AppColors.success,
            ),
            const SizedBox(height: 24),
            Text(
              'All questions answered!',
              style: Theme.of(
                context,
              ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Text(
              'Review your answers or complete\nthe interview to see your results.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
            ),
            const SizedBox(height: 32),
            ElevatedButton.icon(
              onPressed: _isCompleting ? null : _completeInterview,
              icon: const Icon(Icons.analytics),
              label: const Text('Complete & View Results'),
            ),
            const SizedBox(height: 12),
            TextButton(
              onPressed: () {
                setState(() {
                  _currentQuestionIndex = 0;
                  _answerController.clear();
                });
              },
              child: const Text('Review Answers'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildFeedbackCard(String feedback) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: theme.colorScheme.primary.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: theme.colorScheme.primary.withValues(alpha: 0.2),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(4),
                decoration: BoxDecoration(
                  color: theme.colorScheme.primary.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Icon(
                  Icons.auto_awesome,
                  size: 16,
                  color: theme.colorScheme.primary,
                ),
              ),
              const SizedBox(width: 8),
              Text(
                'Coach Feedback',
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            feedback,
            style: Theme.of(
              context,
            ).textTheme.bodyMedium?.copyWith(height: 1.5),
          ),
        ],
      ),
    );
  }

  Widget _buildReadOnlyAnswer(String answer) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Theme.of(context).dividerColor),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                Icons.rate_review,
                size: 16,
                color: Theme.of(
                  context,
                ).colorScheme.onSurface.withValues(alpha: 0.65),
              ),
              const SizedBox(width: 6),
              Text(
                'Your Answer',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.65),
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          SelectableText(
            answer,
            style: Theme.of(
              context,
            ).textTheme.bodyMedium?.copyWith(height: 1.5),
          ),
        ],
      ),
    );
  }

  Widget _buildCategoryBadge(String category) {
    final config = _categoryConfig(category, Theme.of(context).brightness);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: config.color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(config.icon, size: 14, color: config.color),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              category,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: config.color,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDifficultyBadge(String difficulty) {
    final color = _difficultyColor(difficulty, Theme.of(context).brightness);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        difficulty,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: color,
        ),
      ),
    );
  }

  ({Color color, IconData icon}) _categoryConfig(
    String category,
    Brightness brightness,
  ) {
    final dark = brightness == Brightness.dark;
    switch (category.toLowerCase()) {
      case 'hr':
        return (
          color: dark ? AppColors.infoLight : const Color(0xFF1565C0),
          icon: Icons.people
        );
      case 'technical':
        return (
          color: dark ? const Color(0xFFCE93D8) : const Color(0xFF7B1FA2),
          icon: Icons.code
        );
      case 'behavioral':
        return (
          color: dark ? AppColors.darkSuccess : const Color(0xFF2E7D32),
          icon: Icons.psychology
        );
      case 'follow-up':
        return (
          color: dark ? AppColors.darkWarning : const Color(0xFFE65100),
          icon: Icons.reply
        );
      default:
        return (
          color: dark ? AppColors.primaryLight : AppColors.primary,
          icon: Icons.help_outline
        );
    }
  }

  Color _difficultyColor(String difficulty, Brightness brightness) {
    final dark = brightness == Brightness.dark;
    switch (difficulty.toLowerCase()) {
      case 'hard':
        return dark ? AppColors.errorLight : AppColors.error;
      case 'medium':
        return dark ? AppColors.darkWarning : AppColors.warning;
      default:
        return dark ? AppColors.darkSuccess : AppColors.success;
    }
  }
}

class _SessionShimmer extends StatelessWidget {
  const _SessionShimmer();

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: ShimmerPlaceholder(
            width: double.infinity,
            height: 6,
            borderRadius: 4,
          ),
        ),
        const SizedBox(height: 16),
        Expanded(
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.all(16),
            children: const [
              ShimmerPlaceholder(width: 120, height: 24, borderRadius: 4),
              SizedBox(height: 20),
              ShimmerPlaceholder(width: double.infinity, height: 80),
              SizedBox(height: 24),
              ShimmerPlaceholder(width: double.infinity, height: 140),
            ],
          ),
        ),
      ],
    );
  }
}
