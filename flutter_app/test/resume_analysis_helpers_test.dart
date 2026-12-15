import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/resume_analysis.dart';

ResumeAnalysis _analysis({
  int score = 72,
  String name = 'cv.pdf',
  List<String> keywords = const [],
}) =>
    ResumeAnalysis(
      id: 'a1',
      resumeId: 'r1',
      resumeFileName: name,
      atsScore: score,
      strengths: const ['Clear layout'],
      weaknesses: const ['No metrics'],
      missingKeywords: keywords,
      suggestions: const ['Add numbers', 'Add summary', 'Fix spacing'],
      experienceSummary: '',
      skillsSummary: '',
      recruiterFeedback: '',
      createdAt: DateTime.utc(2026, 1, 1),
    );

void main() {
  test('clampedScore bounds the ATS score', () {
    expect(_analysis(score: 140).clampedScore, 100);
    expect(_analysis(score: -3).clampedScore, 0);
  });

  test('keyword and strength predicates reflect the lists', () {
    expect(_analysis().hasMissingKeywords, isFalse);
    expect(_analysis(keywords: const ['Go']).hasMissingKeywords, isTrue);
    expect(_analysis().hasStrengths, isTrue);
  });

  test('topSuggestions respects the limit and displayName falls back', () {
    expect(_analysis().topSuggestions(2), ['Add numbers', 'Add summary']);
    expect(_analysis(name: '  ').displayName, 'Resume');
  });
}
