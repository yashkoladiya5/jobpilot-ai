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
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';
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

  Future<void> openDialog(WidgetTester tester) async {
    await tester.tap(
      find.byTooltip('Start a new AI interview session'),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('the floating action button opens the new session dialog',
      (tester) async {
    await pumpScreen(tester);

    await openDialog(tester);

    expect(find.text('New Interview Session'), findsOneWidget);
    expect(find.text('Company Name'), findsOneWidget);
    expect(find.text('Role'), findsOneWidget);
  });

  testWidgets('Cancel closes the dialog and leaves the state untouched',
      (tester) async {
    await pumpScreen(tester);
    await openDialog(tester);

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsNothing);
    expect(bloc.state, isA<InterviewSessionsLoaded>());
  });

  testWidgets('Generate with empty fields closes without emitting an error',
      (tester) async {
    await pumpScreen(tester);
    await openDialog(tester);

    await tester.tap(find.text('Generate'));
    await tester.pumpAndSettle();

    expect(find.byType(AlertDialog), findsNothing);
    expect(bloc.state, isA<InterviewSessionsLoaded>());
  });

  testWidgets('Generate with company and role closes and surfaces the '
      'job-analysis guidance error', (tester) async {
    await pumpScreen(tester);
    await openDialog(tester);

    await tester.enterText(find.byType(TextField).at(0), 'Acme');
    await tester.enterText(find.byType(TextField).at(1), 'Engineer');
    await tester.tap(find.text('Generate'));
    // The dispatch rides the dialog future's microtask chain; drive it
    // through the real event loop instead of a single settle pass.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(find.byType(AlertDialog), findsNothing);
    expect(bloc.state, isA<InterviewError>());
    expect(
      find.text('Select a job analysis first to generate interview questions.'),
      findsOneWidget,
    );
  });
}