import 'package:dartz/dartz.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';
import 'package:jobpilot_ai/domain/usecases/resume/delete_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/get_resumes_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/set_primary_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/upload_resume_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/resume/resume_screen.dart';
import 'support/fake_file_picker.dart';

/// Returns a fixed resume list so duplicate detection has something to match.
class StubResumeRepository implements ResumeRepository {
  StubResumeRepository(this.resumes);

  final List<Resume> resumes;
  final List<String> uploadedPaths = [];

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async => Right(resumes);

  @override
  Future<Either<Failure, Resume>> uploadResume(String filePath) {
    uploadedPaths.add(filePath);
    return Future.value(
      Right(
        Resume(
          id: 'res-new',
          userId: 'user-1',
          fileName: filePath.split('/').last,
          filePath: filePath,
          isPrimary: false,
          createdAt: DateTime(2026),
        ),
      ),
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Resume existingResume(String fileName) => Resume(
      id: 'res-1',
      userId: 'user-1',
      fileName: fileName,
      filePath: 'https://storage.jobpilot.ai/$fileName',
      isPrimary: true,
      createdAt: DateTime(2025),
    );

void main() {
  late StubResumeRepository repository;
  late ResumeBloc bloc;
  late FakeFilePicker picker;

  setUp(() {
    repository = StubResumeRepository([existingResume('alex_cv.pdf')]);
    bloc = ResumeBloc(
      GetResumesUseCase(repository),
      UploadResumeUseCase(repository),
      DeleteResumeUseCase(repository),
      SetPrimaryResumeUseCase(repository),
    );
    picker = FakeFilePicker(null);
    FilePicker.platform = picker;
  });

  tearDown(() {
    bloc.close();
  });

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<ResumeBloc>.value(
          value: bloc,
          child: const ResumeScreen(),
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

  /// Stages a pick, taps the upload FAB, and lets the validation run.
  Future<void> stageAndPick(WidgetTester tester, PlatformFile file) async {
    picker.result = pickResult([file]);
    await pumpScreen(tester);
    await tester.tap(find.byTooltip('Upload Resume'));
    await tester.pump();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump(const Duration(milliseconds: 300));
  }

  testWidgets('rejects an unsupported file type', (tester) async {
    await stageAndPick(tester, pickedFile(name: 'malware.exe'));

    expect(find.textContaining('Unsupported file type'), findsOneWidget);
    expect(repository.uploadedPaths, isEmpty);
    // The dialog never opens for an invalid pick.
    expect(find.text('Format and size look good'), findsNothing);
  });

  testWidgets('rejects an empty file', (tester) async {
    await stageAndPick(tester, pickedFile(name: 'alex_cv.pdf', size: 0));

    expect(find.textContaining('appears to be empty'), findsOneWidget);
    expect(repository.uploadedPaths, isEmpty);
  });

  testWidgets('rejects a file over the size limit', (tester) async {
    await stageAndPick(
      tester,
      pickedFile(name: 'huge_cv.pdf', size: AppConstants.maxResumeFileSizeBytes + 1),
    );

    expect(find.textContaining('maximum upload size'), findsOneWidget);
    expect(repository.uploadedPaths, isEmpty);
  });

  testWidgets('rejects a duplicate file name', (tester) async {
    // Case-insensitive match against the vault; the extension stays valid so
    // the duplicate check is what rejects the pick.
    await stageAndPick(tester, pickedFile(name: 'ALEX_CV.PDF'));

    expect(
      find.textContaining('is already in your resume vault'),
      findsOneWidget,
    );
    expect(repository.uploadedPaths, isEmpty);
  });

  testWidgets('accepts a valid distinct file', (tester) async {
    await stageAndPick(tester, pickedFile(name: 'new_cv.pdf', path: '/tmp/new_cv.pdf'));

    // Validation passes: the confirmation dialog opens.
    expect(find.text('Format and size look good'), findsOneWidget);
    expect(find.text('new_cv.pdf'), findsWidgets);
    expect(repository.uploadedPaths, isEmpty);
  });
}