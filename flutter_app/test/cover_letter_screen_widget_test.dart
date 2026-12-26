import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letters_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/delete_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/get_resumes_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/set_primary_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/upload_resume_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letter_screen.dart';

/// Minimal ResumeRepository: only getResumes matters for the dropdown.
class FakeResumeRepository implements ResumeRepository {
  Either<Failure, List<Resume>>? resumesResponse;

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async =>
      resumesResponse ?? const Right([tResume]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Minimal AiRepository: only generateCoverLetter matters for this screen.
class FakeAiRepository implements AiRepository {
  Either<Failure, CoverLetter>? generateResponse;

  // When set, generation completes on this future instead, keeping the
  // generating state observable until the test completes it.
  Future<Either<Failure, CoverLetter>>? pendingGenerate;

  @override
  Future<Either<Failure, CoverLetter>> generateCoverLetter(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) =>
      pendingGenerate ??
      Future.value(generateResponse ?? Right(buildCoverLetter()));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const tResume = Resume(
  id: 'res-1',
  userId: 'user-1',
  fileName: 'resume.pdf',
  filePath: '/tmp/resume.pdf',
);

CoverLetter buildCoverLetter() => CoverLetter(
      id: 'cl-1',
      resumeId: 'res-1',
      resumeFileName: 'resume.pdf',
      jobDescription: 'We are hiring a senior Flutter engineer.',
      tone: 'professional',
      coverLetterText:
          'Dear hiring manager, I am excited to apply for this role and '
          'believe my platform experience is a strong match for your team.',
      status: 'completed',
      createdAt: DateTime.utc(2026, 12),
    );

const longDescription =
    'We are hiring a senior Flutter engineer to join our platform team and '
    'build delightful cross-platform experiences for millions of users.';

void main() {
  late FakeResumeRepository resumeRepository;
  late FakeAiRepository aiRepository;
  late ResumeBloc resumeBloc;
  late CoverLetterBloc coverLetterBloc;

  setUp(() {
    resumeRepository = FakeResumeRepository();
    aiRepository = FakeAiRepository();
    resumeBloc = ResumeBloc(
      GetResumesUseCase(resumeRepository),
      UploadResumeUseCase(resumeRepository),
      DeleteResumeUseCase(resumeRepository),
      SetPrimaryResumeUseCase(resumeRepository),
    );
    coverLetterBloc = CoverLetterBloc(
      GenerateCoverLetterUseCase(aiRepository),
      GetCoverLetterUseCase(aiRepository),
      GetCoverLettersUseCase(aiRepository),
    );
  });

  tearDown(() {
    resumeBloc.close();
    coverLetterBloc.close();
  });

  Future<void> pumpScreen(WidgetTester tester) async {
    // The body is a lazy ListView; a tall viewport ensures the form and the
    // generated-letter section are built so they can be found.
    tester.view.physicalSize = const Size(900, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MultiBlocProvider(
        providers: [
          BlocProvider<ResumeBloc>.value(value: resumeBloc),
          BlocProvider<CoverLetterBloc>.value(value: coverLetterBloc),
        ],
        child: const MaterialApp(home: CoverLetterScreen()),
      ),
    );
    // Drive the initial LoadResumes through the real event loop, then pump
    // past the transition frames. pumpAndSettle is avoided while the
    // generating shimmer loops.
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

  testWidgets('renders the form with a disabled generate button',
      (tester) async {
    await pumpScreen(tester);

    expect(find.text('Select Resume'), findsOne);
    expect(find.text('Tone'), findsOne);
    expect(find.text('Select a resume to continue'), findsOne);

    final button = tester.widget<ElevatedButton>(
      find.bySubtype<ElevatedButton>(),
    );
    expect(button.enabled, isFalse);
  });

  testWidgets('gates generation until a resume and description are set',
      (tester) async {
    await pumpScreen(tester);

    // A short description keeps the gate closed even with a resume selected.
    await tester.tap(find.byType(DropdownButtonFormField<Resume>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('resume.pdf').last);
    await tester.pumpAndSettle();
    expect(find.text('Add at least 30 characters of job description'),
        findsOne);

    final button = tester.widget<ElevatedButton>(
      find.bySubtype<ElevatedButton>(),
    );
    expect(button.enabled, isFalse);
  });

  testWidgets('shows the generating state while the request is in flight',
      (tester) async {
    final completer = Completer<Either<Failure, CoverLetter>>();
    aiRepository.pendingGenerate = completer.future;

    await pumpScreen(tester);

    await tester.tap(find.byType(DropdownButtonFormField<Resume>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('resume.pdf').last);
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    final button = tester.widget<ElevatedButton>(
      find.bySubtype<ElevatedButton>(),
    );
    expect(button.enabled, isTrue);

    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);
    // The generating state keeps the shimmer up and the button busy until
    // the future resolves.
    expect(find.text('Generating...'), findsOne);
    expect(find.text('Generated Cover Letter'), findsNothing);

    completer.complete(Right(buildCoverLetter()));
    await drain(tester);

    expect(find.text('Generated Cover Letter'), findsOne);
  });

  testWidgets('shows the error banner and retries', (tester) async {
    aiRepository.generateResponse =
        const Left(Failure.serverFailure(message: 'generation failed'));

    await pumpScreen(tester);

    await tester.tap(find.byType(DropdownButtonFormField<Resume>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('resume.pdf').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);

    expect(find.text('generation failed'), findsOne);
    expect(find.text('Retry'), findsOne);

    aiRepository.generateResponse = null; // back to the success default
    await tester.tap(find.text('Retry'));
    await drain(tester);

    expect(find.text('Generated Cover Letter'), findsOne);
    expect(find.text('generation failed'), findsNothing);
  });

  testWidgets('renders the generated letter and offers a fresh run',
      (tester) async {
    await pumpScreen(tester);

    await tester.tap(find.byType(DropdownButtonFormField<Resume>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('resume.pdf').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).first, longDescription);
    await tester.pump();

    await tester.tap(find.bySubtype<ElevatedButton>());
    await drain(tester);

    expect(find.text('Generated Cover Letter'), findsOne);
    expect(
      find.textContaining('Dear hiring manager'),
      findsOne,
    );
    expect(find.textContaining('words'), findsWidgets);
    expect(find.text('Generate Another'), findsOne);

    // Clearing the form empties the description field; the previous letter
    // stays visible until a new generation replaces it (the bloc state is
    // still Loaded), so assert the unambiguous effect: the inputs cleared.
    await tester.tap(find.text('Generate Another'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextField>(find.byType(TextField).first).controller?.text,
      isEmpty,
    );
  });
}