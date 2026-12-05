import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_match/ai_match_state.dart';

void main() {
  test('isBusy and hasResult reflect the matching lifecycle', () {
    expect(AiMatchMatching().isBusy, isTrue);
    expect(AiMatchInitial().isBusy, isFalse);
    expect(AiMatchInitial().hasResult, isFalse);
    expect(AiMatchMatching().hasResult, isFalse);
  });

  test('errorMessage trims and falls back for blank errors', () {
    expect(AiMatchError('  ').errorMessage, 'Matching failed. Please try again.');
    expect(AiMatchError(' No resume ').errorMessage, 'No resume');
    expect(AiMatchInitial().errorMessage, isNull);
  });
}
