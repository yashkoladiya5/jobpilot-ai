import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';
import 'package:jobpilot_ai/presentation/bloc/ai_resume/ai_resume_state.dart';

ResumeAnalysis _analysis(String id) => ResumeAnalysis(
      id: id,
      resumeId: 'r1',
      resumeFileName: 'cv.pdf',
      atsScore: 80,
      strengths: const [],
      weaknesses: const [],
      missingKeywords: const [],
      suggestions: const [],
      experienceSummary: '',
      skillsSummary: '',
      recruiterFeedback: '',
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  test('analysisOrNull exposes the loaded analysis only', () {
    final analysis = _analysis('a1');
    expect(AiResumeLoaded(analysis).analysisOrNull, same(analysis));
    expect(AiResumeInitial().analysisOrNull, isNull);
  });

  test('hasAnalyses requires a non-empty list', () {
    expect(AiResumeAnalysesLoaded([_analysis('a1')]).hasAnalyses, isTrue);
    expect(AiResumeAnalysesLoaded(const []).hasAnalyses, isFalse);
  });
}
