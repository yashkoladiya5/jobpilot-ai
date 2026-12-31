import 'package:dartz/dartz.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/cover_letter.dart';
import 'package:jobpilot_ai/domain/repositories/ai_repository.dart';
import 'package:jobpilot_ai/domain/usecases/ai/generate_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letter_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/ai/get_cover_letters_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_bloc.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letters_list_screen.dart';

class _FakeAiRepository implements AiRepository {
  Either<Failure, List<CoverLetter>> result = const Right([]);

  @override
  Future<Either<Failure, List<CoverLetter>>> getCoverLetters() async => result;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

CoverLetter _letter({
  required String id,
  String resumeFileName = 'resume.pdf',
  String tone = 'professional',
  String status = 'COMPLETED',
  String text = 'Dear hiring manager, I am excited to apply.',
}) =>
    CoverLetter(
      id: id,
      resumeId: 'res-1',
      resumeFileName: resumeFileName,
      jobDescription: 'Senior Dev role',
      tone: tone,
      coverLetterText: text,
      status: status,
      createdAt: DateTime(2026, 1, 15),
    );

void main() {
  late _FakeAiRepository repository;
  late CoverLetterBloc bloc;

  setUp(() {
    repository = _FakeAiRepository();
    bloc = CoverLetterBloc(
      GenerateCoverLetterUseCase(repository),
      GetCoverLetterUseCase(repository),
      GetCoverLettersUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> pumpScreen(WidgetTester tester) async {
    tester.view.physicalSize = const Size(900, 3000);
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
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 100)),
    );
    for (var i = 0; i < 16; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  testWidgets('normalizes padded and upper-case tones for stats and labels',
      (tester) async {
    repository.result = Right([
      _letter(id: '1', resumeFileName: 'Alpha.pdf', tone: ' enthusiastic '),
      _letter(id: '2', resumeFileName: 'Beta.pdf', tone: 'ENTHUSIASTIC'),
      _letter(id: '3', resumeFileName: 'Gamma.pdf', tone: 'formal'),
    ]);

    await pumpScreen(tester);

    // Two letters share the enthusiastic tone once trimmed/lower-cased, so it
    // is the top tone and should not display a stray leading space.
    expect(find.textContaining('Top Tone: Enthusiastic'), findsOneWidget);
    expect(find.text('Enthusiastic'), findsOneWidget);
    expect(find.text('Enthusiastic tone'), findsNWidgets(2));
    // Padded/upper-case tones still resolve to the tonal colour for the icon.
    final mailIcons = tester
        .widgetList<Icon>(find.byIcon(Icons.mail))
        .toList(growable: false);
    expect(mailIcons[0].color, AppColors.warning);
    expect(mailIcons[1].color, AppColors.warning);
    expect(mailIcons[2].color, AppColors.secondary);
  });

  testWidgets('filtering by a padded tone keeps its letters visible',
      (tester) async {
    repository.result = Right([
      _letter(id: '1', resumeFileName: 'Alpha.pdf', tone: ' professional '),
      _letter(id: '2', resumeFileName: 'Beta.pdf', tone: 'enthusiastic'),
    ]);

    await pumpScreen(tester);

    expect(find.text('Alpha.pdf'), findsOneWidget);
    expect(find.text('Beta.pdf'), findsOneWidget);

    await tester.tap(find.text('Professional'));
    await tester.pumpAndSettle();

    // Before trimming, filtering compared the padded raw tone against the
    // trimmed chip label and reported an empty filter result.
    expect(find.text('Alpha.pdf'), findsOneWidget);
    expect(find.text('Beta.pdf'), findsNothing);
    expect(find.textContaining('No professional tone cover letters'),
        findsNothing);
  });

  testWidgets('renders failed, empty-text and nameless letters defensively',
      (tester) async {
    repository.result = Right([
      _letter(
        id: '1',
        resumeFileName: '',
        tone: 'Casual',
        status: 'FAILED',
        text: '',
      ),
    ]);

    await pumpScreen(tester);

    expect(find.text('Cover Letter'), findsOneWidget);
    expect(find.text('Casual tone'), findsOneWidget);
    expect(find.text('Generating...'), findsOneWidget);
    expect(find.text('Failed'), findsWidgets);
    expect(find.byIcon(Icons.error_outline), findsOneWidget);
  });
}
