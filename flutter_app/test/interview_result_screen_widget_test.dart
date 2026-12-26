import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_result.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/complete_interview_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_result_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_session_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_sessions_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/submit_answer_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/interview_result_screen.dart';

/// Minimal AiRepository: only the result and session fetches matter here.
class FakeAiRepository implements AiRepository {
  Either<Failure, InterviewResult>? resultResponse;
  Either<Failure, InterviewSession>? sessionResponse;

  // When set, the result fetch completes on this future instead, keeping the
  // shimmer state observable until the test completes it.
  Future<Either<Failure, InterviewResult>>? pendingResult;

  @override
  Future<Either<Failure, InterviewResult>> getInterviewResult(
    String sessionId,
  ) =>
      pendingResult ??
      Future.value(resultResponse ?? Right(buildResult()));

  @override
  Future<Either<Failure, InterviewSession>> getInterviewSession(
    String sessionId,
  ) =>
      Future.value(sessionResponse ?? Right(buildSession()));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

InterviewResult buildResult() => InterviewResult(
      overallScore: 74,
      categoryScores: const {'communication': 90, 'technical': 60},
      strengths: const ['Clear structure'],
      improvementAreas: const ['Add metrics'],
      summary: 'Solid performance overall.',
    );

InterviewSession buildSession() => InterviewSession(
      id: 'sess-1',
      companyName: 'Acme Corp',
      role: 'Senior Engineer',
      status: 'completed',
      totalQuestions: 3,
      answeredQuestions: 3,
      score: 74,
      questions: const [],
      createdAt: DateTime(2026, 12),
    );

void main() {
  late FakeAiRepository repository;
  late InterviewBloc bloc;

  setUp(() {
    repository = FakeAiRepository();
    bloc = InterviewBloc(
      GetInterviewSessionsUseCase(repository),
      GetInterviewSessionUseCase(repository),
      SubmitAnswerUseCase(repository),
      CompleteInterviewUseCase(repository),
      GetInterviewResultUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> pumpScreen(
    WidgetTester tester, {
    String sessionId = 'sess-1',
  }) async {
    // The body is a lazy ListView; a tall viewport ensures the lower
    // sections are built so they can be found.
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<InterviewBloc>.value(
          value: bloc,
          child: InterviewResultScreen(sessionId: sessionId),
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

  testWidgets('shows the shimmer while the result loads', (tester) async {
    final completer = Completer<Either<Failure, InterviewResult>>();
    repository.pendingResult = completer.future;

    await pumpScreen(tester);

    expect(find.text('Interview Results'), findsOne);
    // No loaded content yet.
    expect(find.text('Acme Corp'), findsNothing);
    expect(find.text('Strengths'), findsNothing);

    completer.complete(Right(buildResult()));
    await drain(tester);

    expect(find.text('Acme Corp'), findsOne);
  });

  testWidgets('renders the loaded result sections', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Acme Corp'), findsOne);
    expect(find.text('Senior Engineer'), findsOne);

    expect(find.text('Category Scores'), findsOne);
    expect(find.text('communication'), findsOne);
    expect(find.text('90%'), findsOne);
    expect(find.text('technical'), findsOne);
    expect(find.text('60%'), findsOne);

    expect(find.text('Strengths'), findsOne);
    expect(find.text('Clear structure'), findsOne);
    expect(find.text('Improvement Areas'), findsOne);
    expect(find.text('Add metrics'), findsOne);
    expect(find.text('Summary'), findsOne);
    expect(find.text('Solid performance overall.'), findsOne);

    // The score ring tween is finite; settle it to read the final value.
    await tester.pumpAndSettle();
    expect(find.text('Overall Score'), findsOne);
    expect(find.text('74%'), findsOne);

    // The copy action is available once content is loaded.
    expect(find.byIcon(Icons.copy_all_outlined), findsOne);
  });

  testWidgets('shows the error display when the result fails and retries',
      (tester) async {
    repository.resultResponse =
        const Left(Failure.serverFailure(message: 'result failed'));

    await pumpScreen(tester);

    expect(find.text('result failed'), findsOne);
    expect(find.text('Try Again'), findsOne);
    expect(find.text('Acme Corp'), findsNothing);

    repository.resultResponse = null; // back to the success default
    await tester.tap(find.text('Try Again'));
    await drain(tester);

    expect(find.text('Acme Corp'), findsOne);
    expect(find.text('result failed'), findsNothing);
  });

  testWidgets('surfaces a session fetch failure', (tester) async {
    repository.sessionResponse =
        const Left(Failure.serverFailure(message: 'session failed'));

    await pumpScreen(tester);

    expect(find.text('session failed'), findsOne);
    expect(find.text('Acme Corp'), findsNothing);
  });

  testWidgets('reports a blank session id', (tester) async {
    await pumpScreen(tester, sessionId: '   ');

    expect(find.text('Session id is required'), findsOne);
    expect(find.text('Try Again'), findsOne);
  });

  testWidgets('copies the summary to the clipboard', (tester) async {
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

    expect(find.text('Interview summary copied to clipboard'), findsOne);
    expect(copiedText, contains('Interview results — Acme Corp · Senior Engineer'));
    expect(copiedText, contains('Overall score: 74/100'));
    expect(copiedText, contains('Clear structure'));
  });
}