import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/bloc/cover_letter/cover_letter_state.dart';

void main() {
  test('CoverLettersLoaded reports count and emptiness', () {
    final loaded = CoverLettersLoaded(const []);
    expect(loaded.isEmpty, isTrue);
    expect(loaded.count, 0);
  });

  test('isBusy is true only while generating', () {
    expect(CoverLetterGenerating().isBusy, isTrue);
    expect(CoverLetterInitial().isBusy, isFalse);
    expect(CoverLettersLoaded(const []).isBusy, isFalse);
  });

  test('errorMessage trims and falls back for blank errors', () {
    expect(
      CoverLetterError('  ').errorMessage,
      'Cover letter request failed.',
    );
    expect(CoverLetterError(' Tone invalid ').errorMessage, 'Tone invalid');
    expect(CoverLetterInitial().errorMessage, isNull);
  });
}
