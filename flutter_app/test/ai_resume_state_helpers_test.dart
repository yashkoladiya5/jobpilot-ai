import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';

void main() {
  test('AiResumeAnalysesLoaded reports count and emptiness', () {
    final loaded = AiResumeAnalysesLoaded(const []);
    expect(loaded.isEmpty, isTrue);
    expect(loaded.count, 0);
  });

  test('isBusy and errorMessage describe the state', () {
    expect(AiResumeAnalyzing().isBusy, isTrue);
    expect(AiResumeInitial().isBusy, isFalse);
    expect(AiResumeError('  ').errorMessage, 'Resume analysis failed.');
    expect(AiResumeError(' Bad file ').errorMessage, 'Bad file');
    expect(AiResumeInitial().errorMessage, isNull);
  });
}
