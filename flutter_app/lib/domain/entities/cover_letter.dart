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

  factory CoverLetter.fromJson(Map<String, dynamic> json) => CoverLetter(
        id: json['id'] as String,
        resumeId: json['resumeId'] as String? ?? '',
        resumeFileName: json['resumeFileName'] as String? ??
            ((json['resume'] as Map<String, dynamic>?)?['fileName']
                    as String?) ??
            '',
        jobId: json['jobId'] as String?,
        jobDescription: json['jobDescription'] as String? ?? '',
        tone: json['tone'] as String? ?? 'professional',
        coverLetterText: json['coverLetterText'] as String? ?? '',
        status: json['status'] as String? ?? 'COMPLETED',
        createdAt:
            DateTime.tryParse(json['createdAt'] as String? ?? '') ??
                DateTime.now(),
      );

  /// Whether generation has finished and the letter is ready to use.
  bool get isReady => status.toUpperCase() == 'COMPLETED';

  /// True while the AI is still generating the letter.
  bool get isPending =>
      !isReady && status.toUpperCase() != 'FAILED';

  /// True when the letter was generated for a tracked job application.
  bool get hasJobLink => jobId != null && jobId!.trim().isNotEmpty;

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
    return firstLine.length > 80 ? '${firstLine.substring(0, 80)}…' : firstLine;
  }

  /// Rough reading time in minutes at ~200 words per minute, minimum 1.
  int get readingTimeMinutes {
    final words = wordCount;
    if (words == 0) return 0;
    final minutes = (words / 200).ceil();
    return minutes < 1 ? 1 : minutes;
  }
}
