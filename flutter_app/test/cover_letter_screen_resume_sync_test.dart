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
import 'package:jobpilot_ai/presentation/bloc/resume/resume_event.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letter_screen.dart';

class _MutableResumeRepository implements ResumeRepository {
  List<Resume> resumes = const [];

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async => Right(resumes);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeAiRepository implements AiRepository {
  @override
  Future<Either<Failure, CoverLetter>> generateCoverLetter(
    String resumeId,
    String jobDescription, {
    String? jobId,
    String? tone,
  }) async =>
      const Left(Failure.serverFailure(message: 'not used'));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Resume _resume(String id, String fileName) => Resume(
      id: id,
      userId: 'user-1',
      fileName: fileName,
      filePath: '/tmp/$fileName',
    );

void main() {
  late _MutableResumeRepository resumeRepository;
  late _FakeAiRepository aiRepository;
  late ResumeBloc resumeBloc;
  late CoverLetterBloc coverLetterBloc;

  setUp(() {
    resumeRepository = _MutableResumeRepository();
    aiRepository = _FakeAiRepository();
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

  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 2600);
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
    await drain(tester);
  }

  testWidgets('replaces a removed selected resume after a reload',
      (tester) async {
    resumeRepository.resumes = [_resume('r1', 'Alpha.pdf')];
    await pumpScreen(tester);
    expect(find.text('Alpha.pdf'), findsOneWidget);

    resumeRepository.resumes = [_resume('r2', 'Beta.pdf')];
    resumeBloc.add(const LoadResumes());
    await drain(tester);

    expect(tester.takeException(), isNull);
    expect(find.text('Beta.pdf'), findsOneWidget);
    expect(find.text('Alpha.pdf'), findsNothing);
  });

  testWidgets('keeps the selection when the same resume id is refreshed',
      (tester) async {
    resumeRepository.resumes = [_resume('r1', 'Alpha.pdf')];
    await pumpScreen(tester);

    // Same id but updated metadata: the stale Resume instance would fail the
    // dropdown's value/items identity check unless it is refreshed too.
    resumeRepository.resumes = [
      _resume('r1', 'Alpha-renamed.pdf'),
      _resume('r2', 'Beta.pdf'),
    ];
    resumeBloc.add(const LoadResumes());
    await drain(tester);

    expect(tester.takeException(), isNull);
    expect(find.text('Alpha-renamed.pdf'), findsOneWidget);
  });

  testWidgets('clears the selection when the vault becomes empty',
      (tester) async {
    resumeRepository.resumes = [_resume('r1', 'Alpha.pdf')];
    await pumpScreen(tester);

    resumeRepository.resumes = const [];
    resumeBloc.add(const LoadResumes());
    await drain(tester);

    expect(tester.takeException(), isNull);
    expect(find.text('Select a resume to continue'), findsOneWidget);
  });
}
