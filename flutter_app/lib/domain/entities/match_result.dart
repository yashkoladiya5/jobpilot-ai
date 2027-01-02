class MatchResult {
  final double matchScore;
  final List<String> matchedSkills;
  final List<String> missingSkills;
  final List<String> priorityImprovements;
  final List<String> interviewRiskAreas;

  MatchResult({
    required this.matchScore,
    required this.matchedSkills,
    required this.missingSkills,
    required this.priorityImprovements,
    required this.interviewRiskAreas,
  });

  factory MatchResult.fromJson(Map<String, dynamic> json) => MatchResult(
        matchScore: _parseScore(json['matchScore']),
        matchedSkills: _stringList(json['matchedSkills']),
        missingSkills: _stringList(json['missingSkills']),
        priorityImprovements: _stringList(json['priorityImprovements']),
        interviewRiskAreas: _stringList(json['interviewRiskAreas']),
      );

  /// Accepts numeric or numeric-string scores and throws a [FormatException]
  /// for non-numeric present values so the bloc can surface a friendly error
  /// instead of rendering a misleading 0% match.
  static double _parseScore(Object? value) {
    if (value == null) return 0;
    if (value is num && value.isFinite) return value.toDouble();
    if (value is String) {
      final parsed = double.tryParse(value.trim());
      if (parsed != null && parsed.isFinite) return parsed;
    }
    throw const FormatException('Invalid match score in match result payload');
  }

  /// Normalizes a loosely-typed payload array to strings, dropping missing or
  /// non-string entries so a partial AI payload degrades to an empty list
  /// instead of throwing inside the bloc.
  static List<String> _stringList(Object? raw) => raw is List
      ? raw
          .whereType<String>()
          .map((value) => value.trim())
          .where((value) => value.isNotEmpty)
          .toList(growable: false)
      : const <String>[];

  /// Whole-number score suitable for direct display (0-100). The API already
  /// reports a 0-100 score, so it is only clamped — multiplying by 100 here
  /// pinned every real match at 100.
  int get displayScore {
    if (!matchScore.isFinite) return 0;
    return matchScore.clamp(0, 100).round();
  }

  /// Ratio of the role's requirements the resume already covers (0.0–1.0),
  /// or null when the backend reported no skills at all.
  double? get coverageRatio {
    final total = matchedSkills.length + missingSkills.length;
    if (total == 0) return null;
    return (matchedSkills.length / total).clamp(0.0, 1.0);
  }

  /// Display copy for [coverageRatio], e.g. "3 of 5 skills matched", or null
  /// when there is nothing to compare.
  String? get coverageLabel {
    final total = matchedSkills.length + missingSkills.length;
    if (total == 0) return null;
    return '${matchedSkills.length} of $total skills matched';
  }

  /// True when there are actionable improvements to show in a checklist.
  bool get hasImprovements => priorityImprovements.isNotEmpty;

  /// Up to [limit] matched skills, for compact chip rows.
  List<String> topMatchedSkills([int limit = 5]) {
    if (limit <= 0) return const [];
    return matchedSkills.take(limit).toList(growable: false);
  }

  /// Verdict label bucketing the clamped score for quick scanning. The score
  /// arrives on a 0-100 scale, so the buckets use the same scale (clamping to
  /// 0-1 previously labelled every real match "Excellent match").
  String get verdictLabel {
    final score = matchScore.isFinite ? matchScore.clamp(0.0, 100.0) : 0.0;
    if (score >= 80) return 'Excellent match';
    if (score >= 60) return 'Strong match';
    if (score >= 40) return 'Moderate match';
    return 'Weak match';
  }

  /// Number of improvements to prioritize; capped for card layouts.
  int get improvementCount => priorityImprovements.length;

  /// True when the match surfaced at least one skill gap to address.
  bool get hasSkillGaps => missingSkills.isNotEmpty;

  /// Number of skills the resume already covers.
  int get matchedCount => matchedSkills.length;

  /// Number of skills the resume is missing.
  int get missingCount => missingSkills.length;

  /// True when the score lands in the top band (>= 80%).
  bool get isStrongMatch => displayScore >= 80;

  /// Up to [limit] missing skills for a compact gap list.
  List<String> topMissingSkills([int limit = 5]) {
    if (limit <= 0) return const [];
    return missingSkills.take(limit).toList(growable: false);
  }

  /// Up to [limit] improvement actions for a checklist.
  List<String> topImprovements([int limit = 3]) {
    if (limit <= 0) return const [];
    return priorityImprovements.take(limit).toList(growable: false);
  }
}
