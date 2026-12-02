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
        matchScore: (json['matchScore'] as num).toDouble(),
        matchedSkills: List<String>.from(json['matchedSkills'] as List),
        missingSkills: List<String>.from(json['missingSkills'] as List),
        priorityImprovements:
            List<String>.from(json['priorityImprovements'] as List),
        interviewRiskAreas:
            List<String>.from(json['interviewRiskAreas'] as List),
      );

  /// Whole-number score suitable for direct display (0-100).
  int get displayScore => (matchScore * 100).round();

  /// Verdict label bucketing the raw score for quick scanning.
  String get verdictLabel {
    if (matchScore >= 0.8) return 'Excellent match';
    if (matchScore >= 0.6) return 'Strong match';
    if (matchScore >= 0.4) return 'Moderate match';
    return 'Weak match';
  }

  /// Number of improvements to prioritize; capped for card layouts.
  int get improvementCount => priorityImprovements.length;

  /// True when the match surfaced at least one skill gap to address.
  bool get hasSkillGaps => missingSkills.isNotEmpty;
}
