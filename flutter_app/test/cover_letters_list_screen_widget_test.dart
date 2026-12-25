import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letters_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letters_list_screen.dart';

/// Minimal AiRepository: only getCoverLetters matters for this list screen;
/// noSuchMethod covers the rest so the fake stays small.
class FakeAiRepository implements AiRepository {
  Either<Failure, List<CoverLetter>>? getCoverLettersResult;

  @override
  Future<Either<Failure, List<CoverLetter>>> getCoverLetters() async =>
      getCoverLettersResult ?? const Right([]);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

CoverLetter buildLetter({
  String id = 'cl-1',
  String status = 'COMPLETED',
  String tone = 'professional',
}) => CoverLetter(
      id: id,
      resumeId: 'res-1',
      resumeFileName: 'My Resume',
      jobDescription: 'Senior Dev role',
      tone: tone,
      coverLetterText: 'Dear hiring manager, I am excited to apply.',
      status: status,
      createdAt: DateTime(2026, 1, 15),
    );

void main() {
  late FakeAiRepository repository;
  late CoverLetterBloc bloc;

  setUp(() {
    repository = FakeAiRepository();
    bloc = CoverLetterBloc(
      GenerateCoverLetterUseCase(repository),
      GetCoverLetterUseCase(repository),
      GetCoverLettersUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> pumpScreen(WidgetTester tester) async {
    // Tall viewport so the whole list builds (the body is a lazy list).
    tester.view.physicalSize = const Size(900, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        home: BlocProvider<CoverLetterBloc>.value(
          value: bloc,
          child: const CoverLettersListScreen(),
        ),
      ),
    );
    // The mock resolves on the real event loop, so drive the load through
    // runAsync, then pump past the shimmer/transition frames. pumpAndSettle
    // is avoided because the loading shimmer animates infinitely.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('renders the loaded cover letters list', (tester) async {
    repository.getCoverLettersResult = Right([buildLetter()]);

    await pumpScreen(tester);

    expect(find.text('My Resume'), findsWidgets);
    expect(find.text('Ready'), findsWidgets);
    expect(find.text('AI Cover Letter Vault'), findsOneWidget);
    // The tone filter chip is built from the letters' tones.
    expect(find.text('Professional'), findsWidgets);
  });

  testWidgets('shows the error display when loading fails', (tester) async {
    repository.getCoverLettersResult = const Left(
      Failure.serverFailure(message: 'AI unavailable'),
    );

    await pumpScreen(tester);

    expect(find.text('AI unavailable'), findsOneWidget);
    // The list body must not render on top of the error.
    expect(find.text('AI Cover Letter Vault'), findsNothing);
  });

  testWidgets('shows the empty state when there are no letters',
      (tester) async {
    repository.getCoverLettersResult = const Right([]);

    await pumpScreen(tester);

    expect(find.text('No AI Cover Letters Found'), findsOneWidget);
  });

  testWidgets('a PROCESSING letter shows the Generating badge',
      (tester) async {
    repository.getCoverLettersResult = Right([
      buildLetter(status: 'PROCESSING'),
    ]);

    await pumpScreen(tester);

    expect(find.text('Generating'), findsWidgets);
  });
}
