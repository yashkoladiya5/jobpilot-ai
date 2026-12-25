import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/interview_session.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/complete_interview_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_result_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_session_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_interview_sessions_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/submit_answer_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/interview_sessions_screen.dart';

/// Minimal AiRepository: only getInterviewSessions matters for this screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, List<InterviewSession>>? getInterviewSessionsResult;

  @override
  Future<Either<Failure, List<InterviewSession>>> getInterviewSessions() async =>
      getInterviewSessionsResult ?? const Right([]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

InterviewSession buildSession() => InterviewSession(
      id: 's1',
      companyName: 'Acme',
      role: 'Engineer',
      status: 'in_progress',
      totalQuestions: 1,
      answeredQuestions: 0,
      questions: const [],
      createdAt: DateTime.utc(2026),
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

  Future<void> pumpScreen(WidgetTester tester) async {
    // Tall viewport so the whole lazy list builds.
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<InterviewBloc>.value(
          value: bloc,
          child: const InterviewSessionsScreen(),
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

  testWidgets('renders the loaded interview sessions list', (tester) async {
    repository.getInterviewSessionsResult = Right([buildSession()]);

    await pumpScreen(tester);

    // The session card surfaces the company name as text.
    expect(find.text('Acme'), findsWidgets);
  });

  testWidgets('shows the error display when loading fails', (tester) async {
    repository.getInterviewSessionsResult = const Left(
      Failure.serverFailure(message: 'AI unavailable'),
    );

    await pumpScreen(tester);

    expect(find.text('AI unavailable'), findsOneWidget);
  });

  testWidgets('shows the empty state when there are no sessions',
      (tester) async {
    repository.getInterviewSessionsResult = const Right([]);

    await pumpScreen(tester);

    // The empty state offers a "Start Interview" action.
    expect(find.text('Start Interview'), findsOneWidget);
  });
}
