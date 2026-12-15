import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_analysis.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_job/ai_job_state.dart';

JobAnalysis _analysis(String id) => JobAnalysis(
      id: id,
      description: 'desc',
      analyzedAt: DateTime.utc(2026, 1, 1),
      requiredSkills: const [],
      preferredSkills: const [],
      experienceRequired: '',
      missingSkills: const [],
      matchScore: 0,
      recommendations: const [],
    );

void main() {
  test('analysisOrNull exposes the loaded analysis only', () {
    final analysis = _analysis('a1');
    expect(AiJobLoaded(analysis).analysisOrNull, same(analysis));
    expect(AiJobInitial().analysisOrNull, isNull);
  });

  test('hasAnalyses requires a non-empty list', () {
    expect(AiJobAnalysesLoaded([_analysis('a1')]).hasAnalyses, isTrue);
    expect(AiJobAnalysesLoaded(const []).hasAnalyses, isFalse);
    expect(AiJobAnalyzing().hasAnalyses, isFalse);
  });
}
