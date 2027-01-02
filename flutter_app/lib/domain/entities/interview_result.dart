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

  factory InterviewResult.fromJson(Map<String, dynamic> json) {
    final rawCategories = json['categoryScores'];
    return InterviewResult(
      overallScore: _parseScore(json['overallScore']),
      // Non-numeric or non-finite category values are dropped rather than
      // coerced to 0 so they cannot drag the average down with fake zeros.
      categoryScores: rawCategories is Map
          ? Map.fromEntries(rawCategories.entries
              .map((entry) {
                final score = _parseCategoryScore(entry.value);
                return score == null
                    ? null
                    : MapEntry<String, double>('${entry.key}', score);
              })
              .whereType<MapEntry<String, double>>())
          : const <String, double>{},
      strengths: _stringList(json['strengths']),
      improvementAreas: _stringList(json['improvements']),
      summary: json['summary'] is String ? json['summary'] as String : '',
    );
  }

  static double _parseScore(Object? value) {
    if (value is num) return value.isFinite ? value.toDouble() : 0;
    if (value is String) {
      final parsed = double.tryParse(value.trim());
      if (parsed != null && parsed.isFinite) return parsed;
    }
    return 0;
  }

  static double? _parseCategoryScore(Object? value) {
    if (value is num) return value.isFinite ? value.toDouble() : null;
    if (value is String) {
      final parsed = double.tryParse(value.trim());
      if (parsed != null && parsed.isFinite) return parsed;
    }
    return null;
  }

  /// Normalizes a loosely-typed payload array to strings, dropping missing,
  /// blank, or non-string entries instead of throwing inside the bloc.
  static List<String> _stringList(Object? raw) => raw is List
      ? raw
          .whereType<String>()
          .map((value) => value.trim())
          .where((value) => value.isNotEmpty)
          .toList(growable: false)
      : const <String>[];

  /// Whole-number score suitable for direct display (0-100). The API already
  /// reports a 0-100 score (the session summary ends in "/100"), so it is
  /// only clamped — multiplying by 100 here pinned every real result at
  /// 100.
  int get displayScore {
    if (!overallScore.isFinite) return 0;
    return overallScore.clamp(0, 100).round();
  }

  /// Fraction (0.0–1.0) of tracked categories scoring at or above [threshold]
  /// on the API's 0-100 scale, used for a "readiness" summary line.
  double passedCategoryRatio([double threshold = 70]) {
    final finite = categoryScores.values.where((value) => value.isFinite).toList();
    if (finite.isEmpty) return 0;
    final passed = finite.where((value) => value >= threshold).length;
    return passed / finite.length;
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

  /// The highest-scoring finite category, or null when none exist.
  MapEntry<String, double>? get bestCategory {
    final entries = categoryScores.entries.where((e) => e.value.isFinite);
    if (entries.isEmpty) return null;
    return entries.reduce((a, b) => a.value >= b.value ? a : b);
  }

  /// The weakest finite category, or null when none exist.
  MapEntry<String, double>? get weakestCategory {
    final entries = categoryScores.entries.where((e) => e.value.isFinite);
    if (entries.isEmpty) return null;
    return entries.reduce((a, b) => a.value <= b.value ? a : b);
  }

  /// True when the candidate has at least one clear strength to lean on.
  bool get hasStrengths => strengths.isNotEmpty;

  /// Number of tracked scoring categories.
  int get categoryCount => categoryScores.length;

  /// Average of all category scores (0.0–1.0), or 0 when unscored.
  double get averageCategoryScore {
    if (categoryScores.isEmpty) return 0;
    final values = categoryScores.values.where((v) => v.isFinite);
    if (values.isEmpty) return 0;
    return values.reduce((a, b) => a + b) / values.length;
  }

  /// Categories ordered best to worst for a ranked breakdown.
  List<MapEntry<String, double>> get rankedCategories {
    final entries = categoryScores.entries
        .where((entry) => entry.value.isFinite)
        .toList()
      ..sort((a, b) => b.value.compareTo(a.value));
    return List.unmodifiable(entries);
  }

  /// First sentence of the summary for list previews.
  String get summaryPreview {
    final text = summary.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (text.isEmpty) return '';
    final end = text.indexOf(RegExp(r'[.!?]'));
    final snippet = end >= 0 ? text.substring(0, end + 1) : text;
    final chars = snippet.runes.toList(growable: false);
    if (chars.length <= 120) return snippet;
    return '${String.fromCharCodes(chars.take(120))}…';
  }
}
