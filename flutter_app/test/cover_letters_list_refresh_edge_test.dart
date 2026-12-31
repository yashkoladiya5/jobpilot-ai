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
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_event.dart';
import 'package:jobpilot_ai/presentation/pages/ai/cover_letters_list_screen.dart';

class _MutableAiRepository implements AiRepository {
  Either<Failure, List<CoverLetter>> result = const Right([]);
  int calls = 0;

  @override
  Future<Either<Failure, List<CoverLetter>>> getCoverLetters() async {
    calls++;
    return result;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

CoverLetter _letter(String name) => CoverLetter(
      id: name,
      resumeId: 'res-1',
      resumeFileName: name,
      jobDescription: 'Senior Dev role',
      tone: 'professional',
      coverLetterText: 'Dear hiring manager, I am excited to apply.',
      status: 'COMPLETED',
      createdAt: DateTime(2026, 1, 15),
    );

void main() {
  late _MutableAiRepository repository;
  late CoverLetterBloc bloc;

  setUp(() {
    repository = _MutableAiRepository();
    bloc = CoverLetterBloc(
      GenerateCoverLetterUseCase(repository),
      GetCoverLetterUseCase(repository),
      GetCoverLettersUseCase(repository),
    );
  });

  tearDown(() => bloc.close());

  Future<void> drain(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> pumpScreen(WidgetTester tester) async {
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
    await drain(tester);
  }

  testWidgets('pull-to-refresh reloads the vault list', (tester) async {
    repository.result = Right([_letter('Alpha.pdf')]);
    await pumpScreen(tester);
    expect(find.text('Alpha.pdf'), findsOneWidget);

    repository.result = Right([_letter('Beta.pdf')]);
    final refresh = tester
        .widget<RefreshIndicator>(find.byType(RefreshIndicator))
        .onRefresh();
    await drain(tester);
    await refresh;

    expect(repository.calls, 2);
    expect(find.text('Beta.pdf'), findsOneWidget);
    expect(find.text('Alpha.pdf'), findsNothing);
  });

  testWidgets('a failed refresh keeps cached letters and offers a retry',
      (tester) async {
    repository.result = Right([_letter('Alpha.pdf')]);
    await pumpScreen(tester);

    repository.result = const Left(
      Failure.serverFailure(message: 'vault unavailable'),
    );
    bloc.add(const LoadCoverLetters());
    await drain(tester);

    // The cached letter stays on screen alongside the error banner.
    expect(find.text('Alpha.pdf'), findsOneWidget);
    expect(find.text('vault unavailable'), findsOneWidget);
    expect(find.text('AI Cover Letter Vault'), findsOneWidget);

    repository.result = Right([_letter('Gamma.pdf')]);
    await tester.tap(find.text('Retry'));
    await drain(tester);

    expect(find.text('Gamma.pdf'), findsOneWidget);
    expect(find.text('vault unavailable'), findsNothing);
    expect(repository.calls, 3);
  });
}
