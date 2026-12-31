class CareerHistoryPoint {
  final DateTime date;
  final double score;
  final String label;

  CareerHistoryPoint({
    required this.date,
    required this.score,
    required this.label,
  });

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is CareerHistoryPoint &&
        other.date == date &&
        other.score == score &&
        other.label == label;
  }

  @override
  int get hashCode => Object.hash(date, score, label);

  factory CareerHistoryPoint.fromJson(Map<String, dynamic> json) {
    final rawDate = json['date'];
    final rawLabel = json['label'];
    return CareerHistoryPoint(
      date: (rawDate is String ? DateTime.tryParse(rawDate.trim()) : null) ??
          DateTime.now(),
      score: _parseScore(json['score']),
      label: rawLabel is String ? rawLabel : '',
    );
  }
}

double _parseScore(Object? value) {
  if (value is num) return value.isFinite ? value.toDouble() : 0;
  if (value is String) {
    final parsed = double.tryParse(value.trim());
    if (parsed != null && parsed.isFinite) return parsed;
  }
  return 0;
}

/// Represents holistic AI-driven career insights.
/// Tracks progress over time via [CareerHistoryPoint] and provides skill gap analysis.
class CareerInsight {
  final double careerScore;
  final double interviewReadiness;
  final double resumeStrength;
  final double jobMatchQuality;
  final double applicationSuccessRate;
  final List<String> skillGaps;
  final List<String> recommendations;
  final List<CareerHistoryPoint> history;

  CareerInsight({
    required this.careerScore,
    required this.interviewReadiness,
    required this.resumeStrength,
    required this.jobMatchQuality,
    required this.applicationSuccessRate,
    required this.skillGaps,
    required this.recommendations,
    required this.history,
  });

  factory CareerInsight.fromJson(Map<String, dynamic> json) => CareerInsight(
        careerScore: _parseScore(json['careerScore']),
        interviewReadiness: _parseScore(json['interviewReadiness']),
        resumeStrength: _parseScore(json['resumeStrength']),
        jobMatchQuality: _parseScore(json['jobMatchQuality']),
        applicationSuccessRate: _parseScore(json['applicationSuccessRate']),
        skillGaps: _stringList(json['skillGaps']),
        recommendations: _stringList(json['recommendations']),
        history: _parseHistory(json['weeklyProgress']),
      );

  static List<CareerHistoryPoint> _parseHistory(Object? raw) {
    if (raw is! List) return const <CareerHistoryPoint>[];
    final points = <CareerHistoryPoint>[];
    for (final entry in raw) {
      if (entry is! Map) continue;
      try {
        points.add(
          CareerHistoryPoint.fromJson(Map<String, dynamic>.from(entry)),
        );
      } on TypeError {
        // Skip history entries with non-string keys instead of dropping the
        // whole insight payload.
      }
    }
    return points;
  }

  /// Normalizes the backend's loosely-typed string arrays: drops non-string
  /// entries, trims blanks, and removes duplicates while preserving order.
  static List<String> _stringList(dynamic raw) {
    if (raw is! List) return const <String>[];
    final seen = <String>{};
    final result = <String>[];
    for (final entry in raw) {
      if (entry is! String) continue;
      final value = entry.trim();
      if (value.isEmpty) continue;
      // Deduplicate case-insensitively while keeping the first spelling.
      if (!seen.add(value.toLowerCase())) continue;
      result.add(value);
    }
    return result;
  }

  /// Average of all tracked health dimensions as a 0-100 score. Values are
  /// clamped so partial/inconsistent AI payloads cannot produce out-of-range
  /// badges.
  int get overallHealth {
    final weights = [
      careerScore,
      interviewReadiness,
      resumeStrength,
      jobMatchQuality,
      applicationSuccessRate,
    ];
    final finite = weights.where((value) => value.isFinite).toList();
    if (finite.isEmpty) return 0;
    final avg = finite.reduce((a, b) => a + b) / finite.length;
    return avg.clamp(0, 100).round();
  }

  /// True when at least one skill gap was flagged for follow-up.
  bool get hasSkillGaps => skillGaps.isNotEmpty;

  /// True when trend history exists for a sparkline/chart view.
  bool get hasHistory => history.isNotEmpty;

  /// Up to [limit] gaps, most relevant first as returned by the backend.
  List<String> topSkillGaps([int limit = 3]) {
    if (limit <= 0) return const [];
    return skillGaps.take(limit).toList(growable: false);
  }

  /// Change in career score between the most recent two history points, or
  /// null when fewer than two points exist. Positive means improving.
  double? get recentTrend {
    if (history.length < 2) return null;
    final sorted = [...history]..sort((a, b) => a.date.compareTo(b.date));
    final delta = sorted.last.score - sorted[sorted.length - 2].score;
    return delta.isFinite ? delta : null;
  }

  /// Signed display label for [recentTrend], e.g. "+4.2 pts" or "No change".
  String get trendLabel {
    final delta = recentTrend;
    if (delta == null) return 'Not enough history';
    if (delta.abs() < 0.05) return 'No change';
    final rounded = delta.toStringAsFixed(1);
    return delta > 0 ? '+$rounded pts' : '$rounded pts';
  }

  /// True when the career score is trending upward between recent points.
  bool get isImproving => (recentTrend ?? 0) > 0;

  /// Compact arrow indicating the recent trend direction.
  String get trendArrow {
    final delta = recentTrend;
    if (delta == null || delta.abs() < 0.05) return '→';
    return delta > 0 ? '▲' : '▼';
  }

  /// History points ordered oldest to newest for charts.
  List<CareerHistoryPoint> get sortedHistory {
    final points = [...history]..sort((a, b) => a.date.compareTo(b.date));
    return List.unmodifiable(points);
  }

  /// Most recent history point, or null when no history exists.
  CareerHistoryPoint? get latestPoint =>
      sortedHistory.isEmpty ? null : sortedHistory.last;

  /// True when the AI returned at least one recommendation.
  bool get hasRecommendations => recommendations.isNotEmpty;

  /// Up to [limit] recommendations, most relevant first.
  List<String> topRecommendations([int limit = 3]) {
    if (limit <= 0) return const [];
    return recommendations.take(limit).toList(growable: false);
  }

  /// Coarse 0-100 score band label for badges and summaries.
  String get overallBand {
    final score = overallHealth;
    if (score >= 80) return 'Excellent';
    if (score >= 60) return 'Strong';
    if (score >= 40) return 'Developing';
    return 'Needs work';
  }
}
