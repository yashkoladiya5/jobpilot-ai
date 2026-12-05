import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/bloc/interview/interview_state.dart';

void main() {
  test('InterviewSessionsLoaded reports count and emptiness', () {
    final empty = InterviewSessionsLoaded(const []);
    expect(empty.isEmpty, isTrue);
    expect(empty.count, 0);

    expect(InterviewSessionsLoaded(const []).isEmpty, isTrue);
  });

  test('isBusy is true only for loading/submitting states', () {
    expect(InterviewLoading().isBusy, isTrue);
    expect(InterviewAnswerSubmitting().isBusy, isTrue);
    expect(InterviewInitial().isBusy, isFalse);
    expect(InterviewSessionsLoaded(const []).isBusy, isFalse);
  });

  test('errorMessage trims and falls back for blank errors', () {
    expect(InterviewError('  ').errorMessage, 'Interview request failed.');
    expect(InterviewError(' Session missing ').errorMessage, 'Session missing');
    expect(InterviewInitial().errorMessage, isNull);
  });
}
