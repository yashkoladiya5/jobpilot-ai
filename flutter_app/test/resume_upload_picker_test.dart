import 'package:dartz/dartz.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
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

/// Records the uploaded path and answers the list loads with [resumes].
class RecordingResumeRepository implements ResumeRepository {
  RecordingResumeRepository([this.resumes = const []]);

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

void main() {
  late RecordingResumeRepository repository;
  late ResumeBloc bloc;
  late FakeFilePicker picker;

  setUp(() {
    repository = RecordingResumeRepository();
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

  /// Taps the upload FAB and lets the staged picker result settle.
  Future<void> tapUpload(WidgetTester tester) async {
    await tester.tap(find.byTooltip('Upload Resume'));
    await tester.pump();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
  }

  testWidgets('uploads a valid pick after the confirmation dialog',
      (tester) async {
    picker.result = pickResult([
      pickedFile(name: 'alex_cv.pdf', path: '/tmp/alex_cv.pdf'),
    ]);

    await pumpScreen(tester);
    await tapUpload(tester);

    // The confirmation dialog names the picked file.
    expect(find.text('alex_cv.pdf'), findsWidgets);
    expect(find.text('Format and size look good'), findsOneWidget);

    await tester.tap(find.text('Upload'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(picker.pickCalls, 1);
    // The screen passes the resume extension whitelist to the picker.
    expect(picker.lastAllowedExtensions, containsAll(['pdf', 'doc', 'docx', 'txt']));
    expect(repository.uploadedPaths, ['/tmp/alex_cv.pdf']);
  });

  testWidgets('cancelling at the confirmation discards the pick',
      (tester) async {
    picker.result = pickResult([
      pickedFile(name: 'alex_cv.pdf', path: '/tmp/alex_cv.pdf'),
    ]);

    await pumpScreen(tester);
    await tapUpload(tester);

    await tester.tap(find.text('Cancel'));
    await tester.pump();
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    await tester.pump();

    expect(repository.uploadedPaths, isEmpty);
  });

  testWidgets('a cancelled picker does nothing', (tester) async {
    picker.result = null;

    await pumpScreen(tester);
    await tapUpload(tester);

    expect(picker.pickCalls, 1);
    // The screen stays on the empty-vault state; nothing was staged.
    expect(find.text('Your resume vault is empty'), findsOneWidget);
    expect(repository.uploadedPaths, isEmpty);
  });

  testWidgets('a picked file without a path is reported', (tester) async {
    picker.result = pickResult([
      pickedFile(name: 'alex_cv.pdf', path: null),
    ]);

    await pumpScreen(tester);
    await tapUpload(tester);
    await tester.pump(const Duration(milliseconds: 300));

    expect(
      find.text('That file could not be read. Please choose it again.'),
      findsOneWidget,
    );
    expect(repository.uploadedPaths, isEmpty);
  });
}