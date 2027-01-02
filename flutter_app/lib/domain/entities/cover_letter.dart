/// Clips [text] to [max] Unicode code points, appending an ellipsis when cut
/// so previews never split surrogate pairs.
String _clipPreview(String text, int max) {
  final chars = text.runes.toList(growable: false);
  if (chars.length <= max) return text;
  return '${String.fromCharCodes(chars.take(max))}…';
}

class CoverLetter {
  final String id;
  final String resumeId;
  final String resumeFileName;
  final String? jobId;
  final String jobDescription;
  final String tone;
  final String coverLetterText;
  final String status;
  final DateTime createdAt;

  CoverLetter({
    required this.id,
    required this.resumeId,
    required this.resumeFileName,
    this.jobId,
    required this.jobDescription,
    required this.tone,
    required this.coverLetterText,
    required this.status,
    required this.createdAt,
  });

  factory CoverLetter.fromJson(Map<String, dynamic> json) {
    final nestedResume = json['resume'];
    final nestedFileName = nestedResume is Map &&
            nestedResume['fileName'] is String
        ? nestedResume['fileName'] as String
        : '';
    final rawFileName = json['resumeFileName'];
    return CoverLetter(
      id: _asString(json['id']),
      resumeId: _asString(json['resumeId']),
      resumeFileName: rawFileName is String ? rawFileName : nestedFileName,
      jobId: json['jobId'] is String ? json['jobId'] as String : null,
      jobDescription: _asString(json['jobDescription']),
      tone: _asStringOr(json['tone'], 'professional'),
      coverLetterText: _asString(json['coverLetterText']),
      status: _asStringOr(json['status'], 'COMPLETED'),
      createdAt: _parseDate(json['createdAt']),
    );
  }

  static String _asString(Object? value) => value is String ? value : '';

  static String _asStringOr(Object? value, String fallback) =>
      value is String ? value : fallback;

  static DateTime _parseDate(Object? value) {
    if (value is String) {
      final parsed = DateTime.tryParse(value.trim());
      if (parsed != null) return parsed;
    }
    return DateTime.now();
  }

  /// Whether generation has finished and the letter is ready to use.
  bool get isReady => status.toUpperCase() == 'COMPLETED';

  /// True while the AI is still generating the letter.
  bool get isPending =>
      !isReady && status.toUpperCase() != 'FAILED';

  /// True when the letter was generated for a tracked job application.
  bool get hasJobLink => jobId != null && jobId!.trim().isNotEmpty;

  /// True when the letter body has renderable content.
  bool get hasBody => coverLetterText.trim().isNotEmpty;

  /// Title-cased tone for display ("professional" -> "Professional").
  String get displayTone {
    final trimmed = tone.trim();
    if (trimmed.isEmpty) return 'Professional';
    return '${trimmed[0].toUpperCase()}${trimmed.substring(1).toLowerCase()}';
  }

  /// Letter body with leading/trailing blank lines removed, safe to render in
  /// a preview pane without awkward gaps.
  String get trimmedBody => coverLetterText.trim();

  /// Whole-word count of the letter body for quick quality checks.
  int get wordCount => coverLetterText
      .trim()
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty)
      .length;

  /// First line heuristic used as a preview in list views.
  String get preview {
    final text = coverLetterText.trim();
    if (text.isEmpty) return '';
    final firstLine = text.split('\n').first.trim();
    return _clipPreview(firstLine, 80);
  }

  /// Rough reading time in minutes at ~200 words per minute, minimum 1.
  int get readingTimeMinutes {
    final words = wordCount;
    if (words == 0) return 0;
    final minutes = (words / 200).ceil();
    return minutes < 1 ? 1 : minutes;
  }

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is CoverLetter &&
        other.id == id &&
        other.resumeId == resumeId &&
        other.resumeFileName == resumeFileName &&
        other.jobId == jobId &&
        other.jobDescription == jobDescription &&
        other.tone == tone &&
        other.coverLetterText == coverLetterText &&
        other.status == status &&
        other.createdAt == createdAt;
  }

  @override
  int get hashCode => Object.hash(
        id,
        resumeId,
        resumeFileName,
        jobId,
        jobDescription,
        tone,
        coverLetterText,
        status,
        createdAt,
      );

  /// True when generation failed and the user should be offered a retry.
  bool get isFailed => status.toUpperCase() == 'FAILED';

  /// True when a job description was captured for context.
  bool get hasJobDescription => jobDescription.trim().isNotEmpty;

  /// Resume name for display, falling back to a neutral label.
  String get displayResumeName {
    final name = resumeFileName.trim();
    return name.isEmpty ? 'Resume' : name;
  }

  /// True when the body is long enough to be worth opening (>= 50 words).
  bool get isSubstantial => wordCount >= 50;

  /// Two-sentence preview used in dense list rows, trimmed to a sane length.
  String get sentencePreview {
    final text = coverLetterText.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (text.isEmpty) return '';
    final match = RegExp(r'^(.+?[.!?])(\s+.+?[.!?])?').firstMatch(text);
    final snippet = (match?.group(0) ?? text).trim();
    return _clipPreview(snippet, 120);
  }

  /// Returns a copy with selected fields replaced, used for local edits and
  /// status transitions without mutating the immutable instance.
  CoverLetter copyWith({
    String? tone,
    String? coverLetterText,
    String? status,
  }) {
    return CoverLetter(
      id: id,
      resumeId: resumeId,
      resumeFileName: resumeFileName,
      jobId: jobId,
      jobDescription: jobDescription,
      tone: tone ?? this.tone,
      coverLetterText: coverLetterText ?? this.coverLetterText,
      status: status ?? this.status,
      createdAt: createdAt,
    );
  }
}
