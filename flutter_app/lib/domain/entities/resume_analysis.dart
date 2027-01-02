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

  factory ResumeAnalysis.fromJson(Map<String, dynamic> json) {
    final nestedResume = json['resume'];
    final nestedFileName = nestedResume is Map &&
            nestedResume['fileName'] is String
        ? nestedResume['fileName'] as String
        : '';
    final rawFileName = json['resumeFileName'];
    return ResumeAnalysis(
      id: _asString(json['id']),
      resumeId: _asString(json['resumeId']),
      resumeFileName: rawFileName is String ? rawFileName : nestedFileName,
      atsScore: _parseScore(json['atsScore']),
      strengths: _stringList(json['strengths']),
      weaknesses: _stringList(json['weaknesses']),
      missingKeywords: _stringList(json['missingKeywords']),
      suggestions: _stringList(json['suggestions']),
      experienceSummary: _asString(json['experienceSummary']),
      skillsSummary: _asString(json['skillsSummary']),
      recruiterFeedback: _asString(json['recruiterFeedback']),
      createdAt: _parseDate(json['createdAt']),
    );
  }

  static String _asString(Object? value) => value is String ? value : '';

  static int _parseScore(Object? value) {
    if (value is int) return value;
    if (value is num && value.isFinite) return value.toInt();
    if (value is String) {
      final parsed = int.tryParse(value.trim());
      if (parsed != null) return parsed;
      final asDouble = double.tryParse(value.trim());
      if (asDouble != null && asDouble.isFinite) return asDouble.toInt();
    }
    return 0;
  }

  static DateTime _parseDate(Object? value) {
    if (value is String) {
      final parsed = DateTime.tryParse(value.trim());
      if (parsed != null) return parsed;
    }
    return DateTime.now();
  }

  /// Normalizes a loosely-typed payload array to strings, dropping missing,
  /// blank, or non-string entries so a partial AI payload degrades to an empty
  /// list instead of throwing.
  static List<String> _stringList(Object? raw) => raw is List
      ? raw
          .whereType<String>()
          .map((value) => value.trim())
          .where((value) => value.isNotEmpty)
          .toList(growable: false)
      : const <String>[];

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
