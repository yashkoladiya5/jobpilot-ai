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

class _FakeAiRepository implements AiRepository {
  InterviewResult result = InterviewResult(
    overallScore: 74,
    categoryScores: const {'communication': 90},
    strengths: const ['Clear structure'],
    improvementAreas: const ['Add metrics'],
    summary: 'Solid performance overall.',
  );
  InterviewSession session = InterviewSession(
    id: 'sess-1',
    companyName: 'Acme Corp',
    role: 'Senior Engineer',
    status: 'completed',
    totalQuestions: 0,
    answeredQuestions: 0,
    score: 74,
    questions: const [],
    createdAt: DateTime(2026, 12),
  );

  @override
  Future<Either<Failure, InterviewResult>> getInterviewResult(
    String sessionId,
  ) async =>
      Right(result);

  @override
  Future<Either<Failure, InterviewSession>> getInterviewSession(
    String sessionId,
  ) async =>
      Right(session);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late _FakeAiRepository repository;
  late InterviewBloc bloc;

  setUp(() {
    repository = _FakeAiRepository();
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
    tester.view.physicalSize = const Size(900, 3600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<InterviewBloc>.value(
          value: bloc,
          child: const InterviewResultScreen(sessionId: 'sess-1'),
        ),
      ),
    );
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('clamps non-finite and out-of-range scores without throwing',
      (tester) async {
    repository.result = InterviewResult(
      overallScore: 150,
      categoryScores: const {
        'communication': -20,
        'technical': double.nan,
        'leadership': 140,
      },
      strengths: const [],
      improvementAreas: const [],
      summary: 'Summary',
    );

    await pumpScreen(tester);
    await tester.pump(const Duration(seconds: 2));

    expect(tester.takeException(), isNull);
    expect(find.text('100%'), findsWidgets);
    expect(find.text('0%'), findsNWidgets(2));
    expect(find.text('leadership'), findsOneWidget);
    expect(find.text('140%'), findsNothing);
    expect(find.text('-20%'), findsNothing);
    expect(find.text('NaN%'), findsNothing);
  });

  testWidgets('copies a clamped summary for malformed scores', (tester) async {
    String? copiedText;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copiedText =
            (call.arguments as Map<String, dynamic>)['text'] as String?;
      }
      return null;
    });
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null);
    });

    repository.result = InterviewResult(
      overallScore: double.infinity,
      categoryScores: const {'communication': -10, 'leadership': 130},
      strengths: const ['Clear structure'],
      improvementAreas: const [],
      summary: 'Summary',
    );

    await pumpScreen(tester);
    await tester.tap(find.byIcon(Icons.copy_all_outlined));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));

    expect(copiedText, contains('Overall score: 0/100'));
    expect(copiedText, contains('- communication: 0/100'));
    expect(copiedText, contains('- leadership: 100/100'));
  });

  testWidgets('expands question cards with answers, feedback and empty state',
      (tester) async {
    repository.session = InterviewSession(
      id: 'sess-1',
      companyName: 'Acme Corp',
      role: 'Senior Engineer',
      status: 'completed',
      totalQuestions: 2,
      answeredQuestions: 1,
      score: 74,
      questions: [
        InterviewQuestion(
          id: 'q-1',
          question: 'Tell me about a project you led.',
          category: 'behavioral',
          difficulty: 'medium',
          answer: 'I led a migration project and reduced latency.',
          feedback: 'Strong STAR structure.',
        ),
        InterviewQuestion(
          id: 'q-2',
          question: 'How do you handle conflict?',
          category: 'hr',
          difficulty: 'easy',
        ),
      ],
      createdAt: DateTime(2026, 12),
    );

    await pumpScreen(tester);

    expect(find.text('Question Analysis & Model Answers'), findsOneWidget);
    expect(find.text('Tell me about a project you led.'), findsOneWidget);
    await tester.tap(find.text('Tell me about a project you led.'));
    await tester.pumpAndSettle();
    expect(
      find.text('I led a migration project and reduced latency.'),
      findsOneWidget,
    );
    expect(find.text('Strong STAR structure.'), findsOneWidget);

    await tester.tap(find.text('How do you handle conflict?'));
    await tester.pumpAndSettle();
    expect(find.text('(No response provided)'), findsOneWidget);
  });
}
