import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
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
import 'package:jobpilot_ai/presentation/pages/ai/interview_session_screen.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

InterviewQuestion buildQuestion(
  String id, {
  String text = 'Tell me about a project you led.',
  String? answer,
}) =>
    InterviewQuestion(
      id: id,
      question: text,
      category: 'behavioral',
      difficulty: 'medium',
      answer: answer,
    );

InterviewSession buildSession({
  List<InterviewQuestion>? questions,
  String status = 'in_progress',
}) {
  final list = questions ?? [buildQuestion('q-1')];
  return InterviewSession(
    id: 'sess-1',
    companyName: 'Acme',
    role: 'Engineer',
    status: status,
    totalQuestions: list.length,
    answeredQuestions: list.where((q) => q.isAnswered).length,
    questions: list,
    createdAt: DateTime.utc(2026),
  );
}

InterviewResult buildResult() => InterviewResult(
      overallScore: 78,
      categoryScores: const {'communication': 80},
      strengths: const ['Clear structure'],
      improvementAreas: const ['Add metrics'],
      summary: 'Solid performance.',
    );

class FakeAiRepository implements AiRepository {
  InterviewSession session = buildSession();
  Either<Failure, InterviewSession>? loadResult;
  Future<Either<Failure, InterviewSession>>? pendingLoad;
  Either<Failure, Map<String, dynamic>>? submitResult;
  Either<Failure, InterviewResult>? completeResult;
  Either<Failure, InterviewResult>? resultResult;
  final List<Map<String, String>> submissions = [];
  int loadCalls = 0;
  int completeCalls = 0;

  @override
  Future<Either<Failure, List<InterviewSession>>> getInterviewSessions() async =>
      Right([session]);

  @override
  Future<Either<Failure, InterviewSession>> getInterviewSession(
      String sessionId) {
    loadCalls++;
    return pendingLoad ?? Future.value(loadResult ?? Right(session));
  }

  @override
  Future<Either<Failure, Map<String, dynamic>>> submitAnswer(
      String questionId, String answer) async {
    submissions.add({'questionId': questionId, 'answer': answer});
    if (submitResult != null) return submitResult!;
    session = buildSession(
      questions: session.questions
          .map((q) => q.id == questionId
              ? InterviewQuestion(
                  id: q.id,
                  question: q.question,
                  category: q.category,
                  difficulty: q.difficulty,
                  answer: answer,
                  feedback: q.feedback,
                )
              : q)
          .toList(),
      status: session.status,
    );
    return const Right({'status': 'ok'});
  }

  @override
  Future<Either<Failure, InterviewResult>> completeInterview(
      String sessionId) async {
    completeCalls++;
    return completeResult ?? Right(buildResult());
  }

  @override
  Future<Either<Failure, InterviewResult>> getInterviewResult(
      String sessionId) async =>
      resultResult ?? Right(buildResult());

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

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

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final router = GoRouter(
      initialLocation: '/',
      routes: [
        GoRoute(
          path: '/',
          builder: (context, state) =>
              const InterviewSessionScreen(sessionId: 'sess-1'),
        ),
        GoRoute(
          path: '/ai/interview/result/:id',
          builder: (context, state) => const Scaffold(
            body: Center(child: Text('Result placeholder')),
          ),
        ),
      ],
    );

    await tester.pumpWidget(
      BlocProvider<InterviewBloc>.value(
        value: bloc,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('shows the shimmer and generic title while loading',
      (tester) async {
    repository.pendingLoad =
        Completer<Either<Failure, InterviewSession>>().future;

    await pumpScreen(tester);

    expect(find.byType(ShimmerPlaceholder), findsWidgets);
    expect(find.text('Interview Session'), findsOneWidget);
  });

  testWidgets('renders the question and header when the session loads',
      (tester) async {
    repository.session = buildSession(
      questions: [
        buildQuestion('q-1', text: 'Describe a hard debugging session.'),
        buildQuestion('q-2', text: 'How do you prioritise work?'),
      ],
    );

    await pumpScreen(tester);

    expect(find.text('Acme - Engineer'), findsOneWidget);
    expect(find.text('Question 1 of 2'), findsOneWidget);
    expect(find.text('Describe a hard debugging session.'), findsOneWidget);
  });

  testWidgets('keeps Submit Answer disabled for a short answer',
      (tester) async {
    await pumpScreen(tester);

    await tester.enterText(find.byType(TextField), 'too short');
    await tester.pump();

    await tester.tap(find.text('Submit Answer'));
    await drain(tester);

    expect(repository.submissions, isEmpty);
  });

  testWidgets('submits an answer and marks the question reviewed',
      (tester) async {
    repository.session = buildSession(
      questions: [
        buildQuestion('q-1'),
        buildQuestion('q-2', text: 'How do you prioritise work?'),
      ],
    );

    await pumpScreen(tester);

    final answer =
        'I led a team of four to rebuild the checkout funnel and cut latency by half.';
    await tester.enterText(find.byType(TextField), answer);
    await tester.pump();

    await tester.tap(find.text('Submit Answer'));
    await drain(tester);

    expect(repository.submissions, [
      {'questionId': 'q-1', 'answer': answer},
    ]);
    expect(find.text('Reviewed'), findsOneWidget);
    expect(find.text('Next'), findsOneWidget);
  });

  testWidgets('surfaces an error and retries the session load',
      (tester) async {
    repository.session = buildSession(
      questions: [
        buildQuestion('q-1'),
        buildQuestion('q-2', text: 'How do you prioritise work?'),
      ],
    );
    repository.loadResult = const Left(
      Failure.serverFailure(message: 'Session unavailable'),
    );

    await pumpScreen(tester);

    expect(find.text('Session unavailable'), findsOneWidget);

    repository.loadResult = null;

    await tester.tap(find.text('Try Again'));
    await drain(tester);

    expect(repository.loadCalls, greaterThanOrEqualTo(2));
    expect(find.text('Question 1 of 2'), findsOneWidget);
  });

  testWidgets('opens the result screen once the interview completes',
      (tester) async {
    repository.session = buildSession(
      questions: [buildQuestion('q-1', answer: 'A full recorded answer.')],
      status: 'completed',
    );

    await pumpScreen(tester);
    await drain(tester);

    expect(find.text('Result placeholder'), findsOneWidget);
  });
}