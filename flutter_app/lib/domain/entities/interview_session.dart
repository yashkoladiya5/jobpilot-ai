class InterviewQuestion {
  final String id;
  final String question;
  final String category;
  final String difficulty;
  final String? answer;
  final String? feedback;

  InterviewQuestion({
    required this.id,
    required this.question,
    required this.category,
    required this.difficulty,
    this.answer,
    this.feedback,
  });

  factory InterviewQuestion.fromJson(Map<String, dynamic> json) =>
      InterviewQuestion(
        id: json['id'] as String? ?? '',
        question: json['question'] as String? ?? '',
        category: json['category'] as String? ?? '',
        difficulty: json['difficulty'] as String? ?? '',
        answer: json['answer'] as String?,
        feedback: json['feedback'] as String?,
      );

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is InterviewQuestion &&
        other.id == id &&
        other.question == question &&
        other.category == category &&
        other.difficulty == difficulty &&
        other.answer == answer &&
        other.feedback == feedback;
  }

  @override
  int get hashCode =>
      Object.hash(id, question, category, difficulty, answer, feedback);

  /// True when a non-blank answer has been recorded.
  bool get isAnswered => answer != null && answer!.trim().isNotEmpty;

  /// True when feedback has been generated for the answer.
  bool get hasFeedback => feedback != null && feedback!.trim().isNotEmpty;

  /// Human label for the category, e.g. "behavioral" -> "Behavioral".
  String get displayCategory {
    final value = category.trim();
    if (value.isEmpty) return 'General';
    return '${value[0].toUpperCase()}${value.substring(1).toLowerCase()}';
  }
}

class InterviewSession {
  final String id;
  final String companyName;
  final String role;
  final String status;
  final int totalQuestions;
  final int answeredQuestions;
  final double? score;
  final List<InterviewQuestion> questions;
  final DateTime createdAt;

  InterviewSession({
    required this.id,
    required this.companyName,
    required this.role,
    required this.status,
    required this.totalQuestions,
    required this.answeredQuestions,
    this.score,
    required this.questions,
    required this.createdAt,
  });

  factory InterviewSession.fromJson(Map<String, dynamic> json) {
    final rawQuestions = json['questions'];
    final questions = (rawQuestions is List ? rawQuestions : const <Object?>[])
        .whereType<Map>()
        .map((e) =>
            InterviewQuestion.fromJson(Map<String, dynamic>.from(e)))
        .toList(growable: false);
    final parsedTotal = _parseNonNegativeInt(json['totalQuestions']);
    final parsedAnswered = _parseNonNegativeInt(json['answeredQuestions']);
    return InterviewSession(
      id: _asString(json['id']),
      companyName: _asString(json['companyName']),
      role: _asString(json['role']),
      status: _asString(json['status']),
      // Derive the counts from the questions themselves when the payload
      // omits them, so progress never divides by a missing total.
      totalQuestions: parsedTotal ?? questions.length,
      answeredQuestions:
          parsedAnswered ?? questions.where((q) => q.isAnswered).length,
      score: _parseNullableScore(json['score']),
      questions: questions,
      createdAt: _parseDate(json['createdAt']),
    );
  }

  static String _asString(Object? value) => value is String ? value : '';

  static int? _parseNonNegativeInt(Object? value) {
    if (value is int) return value >= 0 ? value : null;
    if (value is num && value.isFinite && value >= 0) return value.toInt();
    if (value is String) {
      final parsed = int.tryParse(value.trim());
      if (parsed != null && parsed >= 0) return parsed;
    }
    return null;
  }

  static double? _parseNullableScore(Object? value) {
    if (value is num) return value.isFinite ? value.toDouble() : null;
    if (value is String) {
      final parsed = double.tryParse(value.trim());
      if (parsed != null && parsed.isFinite) return parsed;
    }
    return null;
  }

  static DateTime _parseDate(Object? value) {
    if (value is String) {
      final parsed = DateTime.tryParse(value.trim());
      if (parsed != null) return parsed;
    }
    return DateTime.now();
  }

  /// True when the session has been fully answered and scored.
  bool get isCompleted => status.toLowerCase() == 'completed';

  /// Progress through the question set as a 0.0–1.0 fraction.
  double get progress => totalQuestions == 0
      ? 0
      : (answeredQuestions / totalQuestions).clamp(0.0, 1.0);

  /// Question currently awaiting an answer, or null when done.
  InterviewQuestion? get nextQuestion {
    for (final q in questions) {
      if (!q.isAnswered) return q;
    }
    return null;
  }

  /// Questions that already have a recorded answer.
  List<InterviewQuestion> get answeredQuestionList =>
      questions.where((q) => q.isAnswered).toList();

  /// Answered fraction as a rounded percentage for progress badges.
  int get progressPercent => (progress * 100).round();

  /// True when the session has questions but none have been answered yet.
  bool get notStarted => questions.isNotEmpty && answeredQuestions <= 0;

  /// Display label for the status, e.g. "IN_PROGRESS" -> "In progress".
  String get displayStatus {
    final normalized = status.trim().replaceAll('_', ' ').toLowerCase();
    if (normalized.isEmpty) return 'Unknown';
    return '${normalized[0].toUpperCase()}${normalized.substring(1)}';
  }

  /// Score clamped to the 0–100 gauge range, or null when unscored or
  /// non-finite.
  double? get clampedScore {
    final value = score;
    if (value == null || !value.isFinite) return null;
    return value.clamp(0, 100).toDouble();
  }
}
