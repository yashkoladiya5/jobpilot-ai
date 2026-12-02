class InterviewResult {
  final double overallScore;
  final Map<String, double> categoryScores;
  final List<String> strengths;
  final List<String> improvementAreas;
  final String summary;

  InterviewResult({
    required this.overallScore,
    required this.categoryScores,
    required this.strengths,
    required this.improvementAreas,
    required this.summary,
  });

  factory InterviewResult.fromJson(Map<String, dynamic> json) =>
      InterviewResult(
        overallScore: (json['overallScore'] as num).toDouble(),
        categoryScores:
            (json['categoryScores'] as Map<String, dynamic>)
                .map((k, v) => MapEntry(k, (v as num).toDouble())),
        strengths: List<String>.from(json['strengths'] as List),
        improvementAreas:
            List<String>.from(json['improvements'] as List),
        summary: json['summary'] as String,
      );

  /// Whole-number score suitable for direct display (0-100).
  int get displayScore => (overallScore * 100).round();

  /// The highest-scoring category, or null when no category scores exist.
  MapEntry<String, double>? get bestCategory {
    if (categoryScores.isEmpty) return null;
    return categoryScores.entries.reduce(
      (a, b) => a.value >= b.value ? a : b,
    );
  }

  /// The weakest category, or null when no category scores exist.
  MapEntry<String, double>? get weakestCategory {
    if (categoryScores.isEmpty) return null;
    return categoryScores.entries.reduce(
      (a, b) => a.value <= b.value ? a : b,
    );
  }

  /// True when the candidate has at least one clear strength to lean on.
  bool get hasStrengths => strengths.isNotEmpty;
}
