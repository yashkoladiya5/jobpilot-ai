import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/analyze_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analyses_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_job_analysis_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/job_analysis_detail_screen.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

/// Minimal AiRepository: only getJobAnalysis matters for this screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, JobAnalysis>? getAnalysisResult;

  // When set, the detail fetch completes on this future instead, keeping the
  // shimmer state observable until the test completes it.
  Future<Either<Failure, JobAnalysis>>? pendingResult;

  @override
  Future<Either<Failure, JobAnalysis>> getJobAnalysis(String analysisId) =>
      pendingResult ??
      Future.value(getAnalysisResult ?? Right(buildAnalysis()));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

JobAnalysis buildAnalysis() => JobAnalysis(
      id: 'ja-1',
      jobTitle: 'Senior Flutter Engineer',
      description: 'We are hiring a senior Flutter engineer to build the app.',
      analyzedAt: DateTime(2026, 12, 15),
      requiredSkills: const ['Flutter', 'Dart'],
      preferredSkills: const ['GraphQL'],
      experienceRequired: '5+ years',
      missingSkills: const ['Kubernetes', 'Terraform'],
      matchScore: 85,
      recommendations: const ['Highlight Kubernetes in your project section'],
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

  Future<void> pumpScreen(
    WidgetTester tester, {
    Widget? screen,
  }) async {
    // Tall viewport so the whole lazy list builds without scrolling.
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      BlocProvider<AiJobBloc>.value(
        value: bloc,
        child: MaterialApp(
          home: screen ?? const JobAnalysisDetailScreen(analysisId: 'ja-1'),
        ),
      ),
    );
    // Drive the initial load through the real event loop, then pump past the
    // transition frames. pumpAndSettle is avoided while the shimmer loops.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  // Blocs created in setUp deliver state notifications on the real event
  // loop, so tap-driven reloads need a runAsync drain before the UI settles.
  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
  }

  testWidgets('shows the shimmer while the analysis loads', (tester) async {
    final completer = Completer<Either<Failure, JobAnalysis>>();
    repository.pendingResult = completer.future;

    await pumpScreen(tester);

    expect(find.byType(ShimmerPlaceholder), findsWidgets);
    expect(find.text('Required Skills'), findsNothing);

    completer.complete(Right(buildAnalysis()));
    await drain(tester);

    expect(find.text('Senior Flutter Engineer'), findsOne);
  });

  testWidgets('renders the loaded analysis content', (tester) async {
    await pumpScreen(tester);

    final title = tester.widget<SelectableText>(find.byType(SelectableText));
    expect(title.data, 'Senior Flutter Engineer');

    expect(find.textContaining('Analyzed on'), findsOne);
    expect(find.text('2 skill gaps'), findsOne);

    expect(find.text('Required Skills'), findsOne);
    expect(find.text('Flutter'), findsOne);
    expect(find.text('Dart'), findsOne);
    expect(find.text('Preferred Skills'), findsOne);
    expect(find.text('GraphQL'), findsOne);
    expect(find.text('Experience Required'), findsOne);
    expect(find.text('5+ years'), findsOne);
    expect(find.text('Missing Skills'), findsOne);
    expect(find.text('Kubernetes'), findsOne);
    expect(find.text('Terraform'), findsOne);
    expect(find.text('Recommendations'), findsOne);
    expect(
      find.text('Highlight Kubernetes in your project section'),
      findsOne,
    );
    expect(find.text('Original Description'), findsOne);
    expect(
      find.text('We are hiring a senior Flutter engineer to build the app.'),
      findsOne,
    );

    // The score ring tween is finite; settle it to read the final value.
    await tester.pumpAndSettle();
    expect(find.text('Match Score'), findsOne);
    expect(find.text('85%'), findsOne);

    // The copy action only appears once content is loaded.
    expect(find.byIcon(Icons.copy_all_outlined), findsOne);
  });

  testWidgets('shows the error display and retries', (tester) async {
    repository.getAnalysisResult =
        const Left(Failure.serverFailure(message: 'detail failed'));

    await pumpScreen(tester);

    expect(find.text('detail failed'), findsOne);
    expect(find.text('Try Again'), findsOne);

    repository.getAnalysisResult = null; // back to the success default
    await tester.tap(find.text('Try Again'));
    await drain(tester);

    expect(find.text('Required Skills'), findsOne);
    expect(find.text('detail failed'), findsNothing);
  });

  testWidgets('copies the analysis to the clipboard', (tester) async {
    String? copiedText;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copiedText = (call.arguments as Map<String, dynamic>)['text'] as String?;
      }
      return null;
    });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    await pumpScreen(tester);

    await tester.tap(find.byIcon(Icons.copy_all_outlined));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(find.text('Analysis copied to clipboard'), findsOne);
    expect(copiedText, contains('Senior Flutter Engineer'));
    expect(copiedText, contains('Match score: 85/100'));
    expect(copiedText, contains('Required skills:'));
    expect(copiedText, contains('• Flutter'));
    expect(copiedText, contains('Skill gaps:'));
    expect(copiedText, contains('• Kubernetes'));
    expect(copiedText, contains('Recommendations:'));
  });

  testWidgets('reports a blank analysis id', (tester) async {
    await pumpScreen(
      tester,
      screen: const JobAnalysisDetailScreen(analysisId: '   '),
    );

    expect(find.text('Analysis id is required'), findsOne);
    expect(find.text('Try Again'), findsOne);
  });
}