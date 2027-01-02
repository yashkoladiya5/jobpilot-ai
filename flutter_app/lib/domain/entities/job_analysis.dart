/// Represents the AI-generated analysis of a job description.
/// Contains extracted skills, matching scores, and improvement recommendations.
class JobAnalysis {
  final String id;
  final String? jobId;
  final String? jobTitle;
  final String description;
  final DateTime analyzedAt;
  final List<String> requiredSkills;
  final List<String> preferredSkills;
  final String experienceRequired;
  final List<String> missingSkills;
  final double matchScore;
  final List<String> recommendations;

  JobAnalysis({
    required this.id,
    this.jobId,
    this.jobTitle,
    required this.description,
    required this.analyzedAt,
    required this.requiredSkills,
    required this.preferredSkills,
    required this.experienceRequired,
    required this.missingSkills,
    required this.matchScore,
    required this.recommendations,
  });

  factory JobAnalysis.fromJson(Map<String, dynamic> json) => JobAnalysis(
        id: _asString(json['id']),
        jobId: json['jobId'] is String ? json['jobId'] as String : null,
        jobTitle: json['jobTitle'] is String ? json['jobTitle'] as String : null,
        description: _asString(json['jobDescription']),
        analyzedAt: _parseDate(json['analyzedAt']),
        requiredSkills: _stringList(json['requiredSkills']),
        preferredSkills: _stringList(json['preferredSkills']),
        experienceRequired: _asString(json['experienceRequired']),
        missingSkills: _stringList(json['missingSkills']),
        matchScore: _parseScore(json['resumeMatchScore']),
        recommendations: _stringList(json['recommendedChanges']),
      );

  static String _asString(Object? value) => value is String ? value : '';

  static DateTime _parseDate(Object? value) {
    if (value is String) {
      final parsed = DateTime.tryParse(value.trim());
      if (parsed != null) return parsed;
    }
    return DateTime.now();
  }

  static double _parseScore(Object? value) {
    if (value is num) return value.isFinite ? value.toDouble() : 0;
    if (value is String) {
      final parsed = double.tryParse(value.trim());
      if (parsed != null && parsed.isFinite) return parsed;
    }
    return 0;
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

  /// Whole-number match score suitable for direct display (0-100). Clamped so
  /// an out-of-range AI value cannot overflow score rings or progress bars.
  int get displayScore {
    if (!matchScore.isFinite) return 0;
    return matchScore.clamp(0, 100).round();
  }

  /// Number of skills the posting expects that the resume does not list,
  /// surfaced on list cards so gaps are visible before opening the detail.
  int get gapCount => missingSkills.length;

  /// True when the posting lists at least one required skill.
  bool get hasRequiredSkills => requiredSkills.isNotEmpty;

  /// Combined must-have and nice-to-have skill list without duplicates.
  List<String> get allSkills => {
        ...requiredSkills,
        ...preferredSkills,
      }.toList(growable: false);

  /// True when the analysis surfaced at least one skill gap to close.
  bool get hasSkillGaps => missingSkills.isNotEmpty;

  /// Best available title for list views, falling back sensibly.
  String get displayTitle => (jobTitle?.trim().isNotEmpty ?? false)
      ? jobTitle!.trim()
      : 'Job Analysis';

  /// Share of required skills the resume already covers (0.0–1.0), or null
  /// when the posting lists no required skills.
  double? get requirementCoverage {
    if (requiredSkills.isEmpty) return null;
    final missing =
        missingSkills.map((skill) => skill.trim().toLowerCase()).toSet();
    final covered = requiredSkills
        .where((skill) => !missing.contains(skill.trim().toLowerCase()))
        .length;
    return (covered / requiredSkills.length).clamp(0.0, 1.0);
  }

  /// True when the analysis reports a strong resume match (>= 80%).
  bool get isStrongMatch => displayScore >= 80;

  /// True when experience requirements were captured in the analysis.
  bool get hasExperienceInfo => experienceRequired.trim().isNotEmpty;

  /// Up to [limit] recommendations for compact card layouts.
  List<String> topRecommendations([int limit = 3]) {
    if (limit <= 0) return const [];
    return recommendations.take(limit).toList(growable: false);
  }
}
