import 'dart:async';

import 'package:dartz/dartz.dart';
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
import 'package:jobpilot_ai/presentation/widgets/resume_card.dart';

Resume buildResume({
  String id = 'res-1',
  String fileName = 'alex_cv.pdf',
  bool isPrimary = true,
}) =>
    Resume(
      id: id,
      userId: 'user-1',
      fileName: fileName,
      filePath: 'https://storage.jobpilot.ai/$fileName',
      isPrimary: isPrimary,
      createdAt: DateTime(2025, 2),
    );

class FakeResumeRepository implements ResumeRepository {
  Either<Failure, List<Resume>>? getResumesResult;
  Future<Either<Failure, List<Resume>>>? pendingResumes;
  int getCalls = 0;
  int deleteCalls = 0;
  String? deletedId;
  int setPrimaryCalls = 0;
  String? primaryId;

  @override
  Future<Either<Failure, List<Resume>>> getResumes() {
    getCalls++;
    return pendingResumes ?? Future.value(getResumesResult ?? const Right([]));
  }

  @override
  Future<Either<Failure, Unit>> deleteResume(String id) async {
    deleteCalls++;
    deletedId = id;
    return const Right(unit);
  }

  @override
  Future<Either<Failure, Resume>> setPrimaryResume(String id) async {
    setPrimaryCalls++;
    primaryId = id;
    return Right(buildResume(id: id, isPrimary: true));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  late FakeResumeRepository repository;
  late ResumeBloc bloc;

  setUp(() {
    repository = FakeResumeRepository();
    bloc = ResumeBloc(
      GetResumesUseCase(repository),
      UploadResumeUseCase(repository),
      DeleteResumeUseCase(repository),
      SetPrimaryResumeUseCase(repository),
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

  testWidgets('shows the shimmer while the resumes load', (tester) async {
    repository.pendingResumes =
        Completer<Either<Failure, List<Resume>>>().future;

    await pumpScreen(tester);

    expect(find.bySemanticsLabel('Loading your resumes'), findsOneWidget);
    expect(find.text('Your resume vault is empty'), findsNothing);
  });

  testWidgets('shows the empty vault state when there are no resumes',
      (tester) async {
    await pumpScreen(tester);

    expect(find.text('Your resume vault is empty'), findsOneWidget);
    expect(find.text('Upload Resume'), findsOneWidget);
  });

  testWidgets('renders the resumes and the primary banner', (tester) async {
    repository.getResumesResult = Right([
      buildResume(id: 'res-1', fileName: 'alex_cv.pdf'),
      buildResume(id: 'res-2', fileName: 'short_cv.pdf', isPrimary: false),
    ]);

    await pumpScreen(tester);

    expect(find.byType(ResumeCard), findsNWidgets(2));
    expect(find.text('alex_cv.pdf'), findsWidgets);
    expect(find.text('short_cv.pdf'), findsOneWidget);
    expect(find.textContaining('Primary Resume: alex_cv.pdf'), findsOneWidget);
  });

  testWidgets('surfaces an error and retries the load', (tester) async {
    repository.getResumesResult = const Left(
      Failure.serverFailure(message: 'Resume vault offline'),
    );

    await pumpScreen(tester);

    // The listener also shows the failure in a snackbar, so the message
    // appears in both the error panel and the bar.
    expect(find.text('Resume vault offline'), findsWidgets);

    repository.getResumesResult = Right([buildResume()]);

    await tester.tap(find.text('Try Again'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(repository.getCalls, greaterThanOrEqualTo(2));
    expect(find.byType(ResumeCard), findsOneWidget);
  });

  testWidgets('deletes a resume only after confirmation', (tester) async {
    // Primary cards swap the action buttons for a badge, so the delete
    // action is exercised on a secondary resume.
    repository.getResumesResult = Right([
      buildResume(id: 'res-1'),
      buildResume(id: 'res-2', fileName: 'short_cv.pdf', isPrimary: false),
    ]);

    await pumpScreen(tester);

    await tester.tap(find.byTooltip('Delete resume'));
    await tester.pumpAndSettle();
    expect(find.text('Delete Resume'), findsOneWidget);

    await tester.tap(find.text('Delete Permanently'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(repository.deleteCalls, 1);
    expect(repository.deletedId, 'res-2');
  });

  testWidgets('tapping a non-primary resume makes it primary', (tester) async {
    repository.getResumesResult = Right([
      buildResume(id: 'res-1', fileName: 'alex_cv.pdf'),
      buildResume(id: 'res-2', fileName: 'short_cv.pdf', isPrimary: false),
    ]);

    await pumpScreen(tester);

    await tester.tap(find.text('short_cv.pdf'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }

    expect(repository.setPrimaryCalls, 1);
    expect(repository.primaryId, 'res-2');
  });
}