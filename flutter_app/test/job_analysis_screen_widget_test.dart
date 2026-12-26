import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/create_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/delete_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/get_jobs_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/job/update_job_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/job_analysis_screen.dart';

/// Minimal AiRepository: only analyzeJobDescription matters for this screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, JobAnalysis>? analyzeResult;
  // When true the analysis completes on a delayed future so the transient
  // Analyzing state is observable across pumps.
  bool slowAnalysis = false;

  @override
  Future<Either<Failure, JobAnalysis>> analyzeJobDescription(
    String jobDescription, {
    String? jobId,
  }) {
    final result = analyzeResult ??
        Right(
          JobAnalysis(
            id: 'ja-1',
            description: jobDescription,
            analyzedAt: DateTime.utc(2026, 12),
            requiredSkills: const ['Flutter'],
            preferredSkills: const [],
            experienceRequired: '5+ years',
            missingSkills: const [],
            matchScore: 0.8,
            recommendations: const [],
          ),
        );
    if (slowAnalysis) {
      return Future<Either<Failure, JobAnalysis>>.delayed(
        const Duration(milliseconds: 300),
        () => result,
      );
    }
    return Future.value(result);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Minimal JobRepository: only getJobs matters for the saved-job dropdown.
class FakeJobRepository implements JobRepository {
  Either<Failure, List<JobApplication>>? getJobsResult;

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs({
    ApplicationStatus? status,
  }) async =>
      getJobsResult ?? const Right([]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final tJob = JobApplication(
  id: 'job-1',
  companyName: 'Google',
  role: 'Flutter Engineer',
  status: ApplicationStatus.interview,
  appliedDate: DateTime(2025, 2),
);

// Long enough to clear both the screen's 40-character gate and the bloc's.
const longDescription =
    'We are hiring a senior Flutter engineer to join our platform team and '
    'build delightful cross-platform experiences for millions of users.';

void main() {
  late FakeAiRepository aiRepository;
  late FakeJobRepository jobRepository;
  late AiJobBloc aiBloc;
  late JobBloc jobBloc;

  setUp(() {
    aiRepository = FakeAiRepository();
    jobRepository = FakeJobRepository();
    aiBloc = AiJobBloc(
      AnalyzeJobUseCase(aiRepository),
      GetJobAnalysisUseCase(aiRepository),
      GetJobAnalysesUseCase(aiRepository),
    );
    jobBloc = JobBloc(
      getJobsUseCase: GetJobsUseCase(jobRepository),
      getJobUseCase: GetJobUseCase(jobRepository),
      createJobUseCase: CreateJobUseCase(jobRepository),
      updateJobUseCase: UpdateJobUseCase(jobRepository),
      deleteJobUseCase: DeleteJobUseCase(jobRepository),
      jobRepository: jobRepository,
    );
  });

  tearDown(() {
    aiBloc.close();
    jobBloc.close();
  });

  Future<void> pumpScreen(WidgetTester tester) async {
    // Tall viewport so the whole lazy list builds without scrolling.
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MultiBlocProvider(
        providers: [
          BlocProvider<JobBloc>.value(value: jobBloc),
          BlocProvider<AiJobBloc>.value(value: aiBloc),
        ],
        child: const MaterialApp(home: JobAnalysisScreen()),
      ),
    );
    // Drive the initial LoadJobs through the real event loop, then pump past
    // the transition frames. pumpAndSettle is avoided while a state is
    // analyzing: its progress indicator loops forever.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> settleAnalysis(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('renders the input form with a disabled analyze button',
      (tester) async {
    await pumpScreen(tester);

    expect(find.text('Analyze Job Description'), findsOne);
    expect(
      find.textContaining('Paste a job description below to analyze'),
      findsOne,
    );
    expect(find.text('Paste a job description to analyze'), findsOne);
    // ElevatedButton.icon builds a private subclass, so match by subtype.
    final button = tester.widget<ElevatedButton>(find.bySubtype<ElevatedButton>());
    expect(button.enabled, isFalse);
    // No saved jobs means the link dropdown stays hidden.
    expect(find.text('Link to Saved Job'), findsNothing);
  });

  testWidgets('shows the minimum-length hint for short input', (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField), 'short text');
    await tester.pump();

    expect(find.text('Add at least 40 characters to analyze'), findsOne);
    final button = tester.widget<ElevatedButton>(find.bySubtype<ElevatedButton>());
    expect(button.enabled, isFalse);
  });

  testWidgets('analyzes a long description and renders the results',
      (tester) async {
    aiRepository.slowAnalysis = true;
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField), longDescription);
    await tester.pump();

    final button = tester.widget<ElevatedButton>(find.bySubtype<ElevatedButton>());
    expect(button.enabled, isTrue);

    await tester.tap(find.bySubtype<ElevatedButton>());
    // Blocs created in setUp deliver state notifications on the real event
    // loop, so drain it before expecting the transient Analyzing UI.
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
    expect(find.text('Analyzing job description...'), findsOne);

    // Let the delayed analysis future complete, then settle the result
    // animations (the match-score tween is finite).
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 400)),
    );
    await tester.pump();
    await tester.pumpAndSettle();

    expect(find.text('Required Skills'), findsOne);
    expect(find.text('Flutter'), findsOne);
    expect(find.text('Experience Required'), findsOne);
    expect(find.text('5+ years'), findsOne);
    expect(find.text('Match Score'), findsOne);
    expect(find.text('Analyzing job description...'), findsNothing);
  });

  testWidgets('shows the error banner and retries after a failure',
      (tester) async {
    aiRepository.analyzeResult =
        const Left(Failure.serverFailure(message: 'analysis failed'));

    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField), longDescription);
    await tester.pump();
    await tester.tap(find.bySubtype<ElevatedButton>());
    await tester.pump();
    await settleAnalysis(tester);

    expect(find.text('analysis failed'), findsOne);
    expect(find.text('Retry'), findsOne);

    aiRepository.analyzeResult = null; // back to the success default
    await tester.tap(find.text('Retry'));
    await tester.pump();
    await settleAnalysis(tester);

    expect(find.text('Required Skills'), findsOne);
    expect(find.text('Retry'), findsNothing);
  });

  testWidgets('prefills the description from a saved job', (tester) async {
    jobRepository.getJobsResult = Right([tJob]);

    await pumpScreen(tester);

    expect(find.text('Link to Saved Job'), findsOne);

    await tester.tap(find.byType(DropdownButtonFormField<JobApplication>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Google - Flutter Engineer').last);
    await tester.pumpAndSettle();

    // The prefill clears the 40-character gate, enabling the button.
    final button = tester.widget<ElevatedButton>(find.bySubtype<ElevatedButton>());
    expect(button.enabled, isTrue);
    expect(find.textContaining('words ·'), findsOne);
  });
}