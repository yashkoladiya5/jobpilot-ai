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
        id: json['id'] as String,
        jobId: json['jobId'] as String?,
        jobTitle: json['jobTitle'] as String?,
        description: json['jobDescription'] as String,
        analyzedAt: DateTime.parse(json['analyzedAt'] as String),
        requiredSkills: List<String>.from(json['requiredSkills'] as List),
        preferredSkills: List<String>.from(json['preferredSkills'] as List),
        experienceRequired: json['experienceRequired'] as String,
        missingSkills: List<String>.from(json['missingSkills'] as List),
        matchScore: (json['resumeMatchScore'] as num?)?.toDouble() ?? 0,
        recommendations: json['recommendedChanges'] != null
            ? List<String>.from(json['recommendedChanges'] as List)
            : [],
      );

  /// Whole-number match score suitable for direct display (0-100).
  int get displayScore => matchScore.round();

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
}
