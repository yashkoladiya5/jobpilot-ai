import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/match_resume_job_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/delete_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/get_resumes_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/set_primary_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/upload_resume_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/matching_screen.dart';

/// Minimal ResumeRepository: only getResumes matters for the dropdown.
class FakeResumeRepository implements ResumeRepository {
  @override
  Future<Either<Failure, List<Resume>>> getResumes() async =>
      const Right([tResume]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Minimal AiRepository: only matchResumeAndJob matters for this screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, Map<String, dynamic>>? matchResponse;

  // When set, matching completes on this future instead, keeping the
  // matching state observable until the test completes it.
  Future<Either<Failure, Map<String, dynamic>>>? pendingMatch;

  @override
  Future<Either<Failure, Map<String, dynamic>>> matchResumeAndJob(
    String resumeId,
    String jobDescription,
  ) =>
      pendingMatch ??
      Future.value(matchResponse ?? Right(matchData));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const tResume = Resume(
  id: 'res-1',
  userId: 'user-1',
  fileName: 'resume.pdf',
  filePath: '/tmp/resume.pdf',
);

// The API reports matchScore on a 0-100 scale; 85 must render as 85%, not
// the 100% the old ×100-and-clamp getter produced.
final matchData = <String, dynamic>{
  'matchScore': 85.0,
  'matchedSkills': const ['Flutter', 'Dart'],
  'missingSkills': const ['Kubernetes'],
  'priorityImprovements': const ['Add a Kubernetes project'],
  'interviewRiskAreas': const ['System design'],
};

const longDescription =
    'We are hiring a senior Flutter engineer to join our platform team and '
    'build delightful cross-platform experiences for millions of users.';

void main() {
  late FakeResumeRepository resumeRepository;
  late FakeAiRepository aiRepository;
  late ResumeBloc resumeBloc;
  late AiMatchBloc matchBloc;

  setUp(() {
    resumeRepository = FakeResumeRepository();
    aiRepository = FakeAiRepository();
    resumeBloc = ResumeBloc(
      GetResumesUseCase(resumeRepository),
      UploadResumeUseCase(resumeRepository),
      DeleteResumeUseCase(resumeRepository),
      SetPrimaryResumeUseCase(resumeRepository),
    );
    matchBloc = AiMatchBloc(MatchResumeJobUseCase(aiRepository));
  });

  tearDown(() {
    resumeBloc.close();
    matchBloc.close();
  });

  Future<void> pumpScreen(WidgetTester tester) async {
    // The body is a lazy ListView; a tall viewport ensures the lower
    // sections are built so they can be found.
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MultiBlocProvider(
        providers: [
          BlocProvider<ResumeBloc>.value(value: resumeBloc),
          BlocProvider<AiMatchBloc>.value(value: matchBloc),
        ],
        child: const MaterialApp(home: MatchingScreen()),
      ),
    );
    // Drive the initial LoadResumes through the real event loop, then pump
    // past the transition frames. pumpAndSettle is avoided while the
    // matching shimmer loops.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  // Blocs created in setUp deliver state notifications on the real event
  // loop, so tap-driven requests need a runAsync drain before the UI settles.
  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pump();
  }

  Future<void> selectResume(WidgetTester tester) async {
    await tester.tap(find.byType(DropdownButtonFormField<Resume>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('resume.pdf').last);
    await tester.pumpAndSettle();
  }

  testWidgets('renders the gated match form', (tester) async {
    await pumpScreen(tester);

    expect(find.text('Select Resume'), findsOne);
    expect(find.text('Job Description'), findsOne);
    expect(find.text('Paste the full job description here...'), findsOne);

    final button = tester.widget<ElevatedButton>(
      find.bySubtype<ElevatedButton>(),
    );
    expect(button.enabled, isFalse);
  });

  testWidgets('enables matching once a resume and description are set',
      (tester) async {
    await pumpScreen(tester);

    await selectResume(tester);
    final stillBlocked = tester.widget<ElevatedButton>(
      find.bySubtype<ElevatedButton>(),
    );
    expect(stillBlocked.enabled, isFalse);

    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    final button = tester.widget<ElevatedButton>(
      find.bySubtype<ElevatedButton>(),
    );
    expect(button.enabled, isTrue);
  });

  testWidgets('matches and renders the result sections at the real scale',
      (tester) async {
    final completer = Completer<Either<Failure, Map<String, dynamic>>>();
    aiRepository.pendingMatch = completer.future;

    await pumpScreen(tester);
    await selectResume(tester);
    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);
    expect(find.text('Matching...'), findsOne);
    expect(find.text('Matched Skills'), findsNothing);

    completer.complete(Right(matchData));
    await drain(tester);
    // The score ring tween is finite; settle it to read the final value.
    await tester.pumpAndSettle();

    expect(find.text('Matched Skills'), findsOne);
    expect(find.text('Flutter'), findsOne);
    expect(find.text('Dart'), findsOne);
    expect(find.text('Missing Skills'), findsOne);
    expect(find.text('Kubernetes'), findsOne);
    expect(find.text('Priority Improvements'), findsOne);
    expect(find.text('Add a Kubernetes project'), findsOne);
    expect(find.text('Interview Risk Areas'), findsOne);
    expect(find.text('System design'), findsOne);
    // Regression: the 0-100 API score must render as 85%, not 100%.
    expect(find.text('85%'), findsOne);
    expect(find.text('Match Another'), findsOne);
  });

  testWidgets('surfaces the failure and matches again after a retry',
      (tester) async {
    aiRepository.matchResponse =
        const Left(Failure.serverFailure(message: 'match failed'));

    await pumpScreen(tester);
    await selectResume(tester);
    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);

    // The listener shows a snackbar and the form keeps an error banner.
    expect(find.text('match failed'), findsWidgets);
    expect(find.text('Matched Skills'), findsNothing);

    aiRepository.matchResponse = null; // back to the success default
    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);
    await tester.pumpAndSettle();

    expect(find.text('Matched Skills'), findsOne);
  });

  testWidgets('clears the form via Match Another', (tester) async {
    await pumpScreen(tester);
    await selectResume(tester);
    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);
    expect(find.text('Matched Skills'), findsOne);

    await tester.tap(find.text('Match Another'));
    await tester.pumpAndSettle();

    // The description is cleared. The resume selection is dropped, but
    // _buildForm re-resolves it to the primary/first resume, so the dropdown
    // never renders empty while resumes exist. The previous result stays on
    // screen until the next match replaces it (the bloc state is unchanged).
    expect(
      tester.widget<TextField>(find.byType(TextField).first).controller?.text,
      isEmpty,
    );
    expect(find.text('resume.pdf'), findsOne);
  });
}