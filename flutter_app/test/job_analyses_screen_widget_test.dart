import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/job_analyses_screen.dart';

/// Minimal AiRepository: only getJobAnalyses matters for this list screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, List<JobAnalysis>>? getJobAnalysesResult;

  @override
  Future<Either<Failure, List<JobAnalysis>>> getJobAnalyses() async =>
      getJobAnalysesResult ?? const Right([]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

JobAnalysis buildAnalysis() => JobAnalysis(
      id: 'ja-1',
      description: 'We are hiring a senior Flutter engineer.',
      analyzedAt: DateTime.utc(2026, 12),
      requiredSkills: const ['Flutter'],
      preferredSkills: const [],
      experienceRequired: '5+ years',
      missingSkills: const [],
      matchScore: 0.8,
      recommendations: const [],
    );

void main() {
  late FakeAiRepository repository;
  late AiJobBloc bloc;

  setUp(() {
    repository = FakeAiRepository();
    bloc = AiJobBloc(
      AnalyzeJobUseCase(repository),
      GetJobAnalysisUseCase(repository),
      GetJobAnalysesUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> pumpScreen(WidgetTester tester) async {
    // Tall viewport so the whole lazy list builds.
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<AiJobBloc>.value(
          value: bloc,
          child: const JobAnalysesScreen(),
        ),
      ),
    );
    // Drive the load through the real event loop, then pump past the shimmer
    // frames. pumpAndSettle is avoided: the loading shimmer loops forever.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('renders the loaded job analyses list', (tester) async {
    repository.getJobAnalysesResult = Right([buildAnalysis()]);

    await pumpScreen(tester);

    // The card summarises the required skills count.
    expect(find.text('1 required skills'), findsOneWidget);
  });

  testWidgets('shows the error display when loading fails', (tester) async {
    repository.getJobAnalysesResult = const Left(
      Failure.serverFailure(message: 'AI unavailable'),
    );

    await pumpScreen(tester);

    expect(find.text('AI unavailable'), findsOneWidget);
  });

  testWidgets('shows the empty state when there are no analyses',
      (tester) async {
    repository.getJobAnalysesResult = const Right([]);

    await pumpScreen(tester);

    expect(find.text('No job analyses yet'), findsOneWidget);
  });
}
