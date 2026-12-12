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

  /// Whole-number score suitable for direct display (0-100), clamped so a
  /// malformed AI payload cannot exceed the gauge's range.
  int get displayScore {
    final scaled = overallScore * 100;
    if (!scaled.isFinite) return 0;
    return scaled.clamp(0, 100).round();
  }

  /// Fraction (0.0–1.0) of tracked categories scoring at or above [threshold],
  /// used for a "readiness" summary line.
  double passedCategoryRatio([double threshold = 0.7]) {
    if (categoryScores.isEmpty) return 0;
    final passed =
        categoryScores.values.where((value) => value >= threshold).length;
    return passed / categoryScores.length;
  }

  /// Verdict label bucketing the overall score for result headers.
  String get verdictLabel {
    final score = displayScore;
    if (score >= 85) return 'Outstanding';
    if (score >= 70) return 'Strong performance';
    if (score >= 50) return 'Promising';
    return 'Needs practice';
  }

  /// True when the result lists at least one area to work on.
  bool get hasImprovements => improvementAreas.isNotEmpty;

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
