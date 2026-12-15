/// Represents the AI-generated feedback and scoring for an uploaded resume.
/// Includes ATS score, strengths, weaknesses, and recruiter-like feedback.
class ResumeAnalysis {
  final String id;
  final String resumeId;
  final String resumeFileName;
  final int atsScore;
  final List<String> strengths;
  final List<String> weaknesses;
  final List<String> missingKeywords;
  final List<String> suggestions;
  final String experienceSummary;
  final String skillsSummary;
  final String recruiterFeedback;
  final DateTime createdAt;

  ResumeAnalysis({
    required this.id,
    required this.resumeId,
    required this.resumeFileName,
    required this.atsScore,
    required this.strengths,
    required this.weaknesses,
    required this.missingKeywords,
    required this.suggestions,
    required this.experienceSummary,
    required this.skillsSummary,
    required this.recruiterFeedback,
    required this.createdAt,
  });

  factory ResumeAnalysis.fromJson(Map<String, dynamic> json) => ResumeAnalysis(
        id: json['id'] as String,
        resumeId: json['resumeId'] as String,
        resumeFileName: json['resumeFileName'] as String? ??
            ((json['resume'] as Map<String, dynamic>?)?['fileName'] as String?) ?? '',
        atsScore: json['atsScore'] as int,
        strengths: List<String>.from(json['strengths'] as List),
        weaknesses: List<String>.from(json['weaknesses'] as List),
        missingKeywords: List<String>.from(json['missingKeywords'] as List),
        suggestions: List<String>.from(json['suggestions'] as List),
        experienceSummary: json['experienceSummary'] as String,
        skillsSummary: json['skillsSummary'] as String,
        recruiterFeedback: json['recruiterFeedback'] as String,
        createdAt: DateTime.parse(json['createdAt'] as String),
      );

  /// Returns whether the ATS score is considered excellent (>= 80).
  bool get isExcellentScore => atsScore >= 80;

  /// Returns whether the resume needs significant rework (< 50).
  bool get needsImprovement => atsScore < 50;

  /// Total improvement items across weaknesses and suggestions.
  int get actionItemCount => weaknesses.length + suggestions.length;

  /// True when keyword optimization is the dominant gap.
  bool get isKeywordGapCritical =>
      missingKeywords.length > strengths.length;

  /// ATS score clamped to the 0–100 gauge range.
  int get clampedScore => atsScore.clamp(0, 100);

  /// True when at least one keyword is missing from the resume.
  bool get hasMissingKeywords => missingKeywords.isNotEmpty;

  /// True when the analysis lists strengths to keep.
  bool get hasStrengths => strengths.isNotEmpty;

  /// Up to [limit] suggestions for a compact action list.
  List<String> topSuggestions([int limit = 3]) {
    if (limit <= 0) return const [];
    return suggestions.take(limit).toList(growable: false);
  }

  /// Resume name for display, falling back to a neutral label.
  String get displayName {
    final name = resumeFileName.trim();
    return name.isEmpty ? 'Resume' : name;
  }
}
