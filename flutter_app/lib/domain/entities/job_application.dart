import 'package:freezed_annotation/freezed_annotation.dart';
part 'job_application.freezed.dart';
part 'job_application.g.dart';

/// Represents a user's job application in the system.
/// Tracks company, role, current status, and optional notes.
@freezed
class JobApplication with _$JobApplication {
  const factory JobApplication({
    required String id,
    required String companyName,
    required String role,
    String? jobUrl,
    String? salaryRange,
    String? location,
    required ApplicationStatus status,
    String? notes,
    String? resumeId,
    required DateTime appliedDate,
    DateTime? createdAt,
    DateTime? updatedAt,
    @Default(false) bool isFavorite,
    @Default(0) int interviewRounds,
  }) = _JobApplication;

  const JobApplication._(); // Added for custom getters in Freezed

  factory JobApplication.fromJson(Map<String, dynamic> json) =>
      _$JobApplicationFromJson(json);

  bool get hasNotes => notes != null && notes!.trim().isNotEmpty;
  bool get hasSalaryInfo => salaryRange != null && salaryRange!.trim().isNotEmpty;
  bool get hasJobUrl => jobUrl != null && jobUrl!.trim().isNotEmpty;

  /// Location for display, falling back to a muted placeholder when unknown.
  String get displayLocation {
    final value = location?.trim();
    return (value == null || value.isEmpty) ? 'Location not specified' : value;
  }

  /// Whole days since the application was submitted; never negative even if
  /// the server clock is slightly ahead of the device.
  int get daysSinceApplied {
    final days = DateTime.now().difference(appliedDate).inDays;
    return days < 0 ? 0 : days;
  }

  /// Terminal stages that no longer move forward through the pipeline.
  bool get isClosed =>
      status == ApplicationStatus.rejected ||
      status == ApplicationStatus.withdrawn;

  /// Company initials (up to two letters) for avatar placeholders.
  String get companyInitials {
    final parts = companyName.trim().split(RegExp(r'\s+'))..removeWhere((p) => p.isEmpty);
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return (parts.first[0] + parts.last[0]).toUpperCase();
  }

  /// True once the application has moved past the saved stage.
  bool get isApplied => status != ApplicationStatus.saved;

  /// True while the application is still actionable by the user.
  bool get isActionable =>
      status == ApplicationStatus.saved ||
      status == ApplicationStatus.applied ||
      status == ApplicationStatus.interview;
}

/// Standardized enum representing all possible stages of a job application.
@JsonEnum(valueField: 'value')
enum ApplicationStatus {
  @JsonValue('SAVED')
  saved('SAVED'),
  @JsonValue('APPLIED')
  applied('APPLIED'),
  @JsonValue('INTERVIEW')
  interview('INTERVIEW'),
  @JsonValue('OFFER')
  offer('OFFER'),
  @JsonValue('REJECTED')
  rejected('REJECTED'),
  @JsonValue('WITHDRAWN')
  withdrawn('WITHDRAWN');

  final String value;
  const ApplicationStatus(this.value);

  String toJson() => value;

  static ApplicationStatus fromJson(String json) {
    return ApplicationStatus.values.firstWhere(
      (e) => e.value == json,
      orElse: () => ApplicationStatus.saved,
    );
  }
}
