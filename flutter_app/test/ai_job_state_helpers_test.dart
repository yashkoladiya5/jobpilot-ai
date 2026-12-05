import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';

void main() {
  test('AiJobAnalysesLoaded reports count and emptiness', () {
    final loaded = AiJobAnalysesLoaded(const []);
    expect(loaded.isEmpty, isTrue);
    expect(loaded.count, 0);
  });

  test('isBusy and errorMessage describe the state', () {
    expect(AiJobAnalyzing().isBusy, isTrue);
    expect(AiJobInitial().isBusy, isFalse);
    expect(AiJobError('  ').errorMessage, 'Job analysis failed.');
    expect(AiJobError(' Quota exceeded ').errorMessage, 'Quota exceeded');
    expect(AiJobInitial().errorMessage, isNull);
  });
}
