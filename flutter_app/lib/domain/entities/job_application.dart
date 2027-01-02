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

  /// True when a safe, openable web URL was provided with the application.
  /// Non-http(s) values (javascript:, file:, etc.) are treated as absent so
  /// the UI never offers to launch them.
  bool get hasJobUrl {
    final raw = jobUrl?.trim();
    if (raw == null || raw.isEmpty) return false;
    // Reject whitespace/control bytes and embedded credentials, matching the
    // backend's safe-URL check so the UI never launches a URL the API rejects.
    if (RegExp(r'[\u0000-\u001f\u007f\s]').hasMatch(raw)) return false;
    final uri = Uri.tryParse(raw);
    if (uri == null || !uri.hasAuthority) return false;
    if (uri.userInfo.isNotEmpty) return false;
    final scheme = uri.scheme.toLowerCase();
    return scheme == 'http' || scheme == 'https';
  }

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

  /// Company initials (up to two letters) for avatar placeholders. Uses
  /// characters rather than UTF-16 code units so accented or emoji names do
  /// not render broken surrogate halves.
  String get companyInitials {
    final parts = companyName.trim().split(RegExp(r'\s+'))
      ..removeWhere((p) => p.isEmpty);
    if (parts.isEmpty) return '?';
    String firstChar(String value) => String.fromCharCodes(value.runes.take(1));
    if (parts.length == 1) return firstChar(parts.first).toUpperCase();
    return (firstChar(parts.first) + firstChar(parts.last)).toUpperCase();
  }

  /// True once the application has moved past the saved stage.
  bool get isApplied => status != ApplicationStatus.saved;

  /// True while the application is still actionable by the user.
  bool get isActionable =>
      status == ApplicationStatus.saved ||
      status == ApplicationStatus.applied ||
      status == ApplicationStatus.interview;

  /// Company + role in one line for list rows, skipping blank segments so no
  /// stray separators appear when either value is missing.
  String get headerLabel {
    final company = companyName.trim();
    final title = role.trim();
    if (company.isEmpty) return title;
    if (title.isEmpty) return company;
    return '$company · $title';
  }

  /// True when the application is stale: still open but untouched for more
  /// than [days] days. Useful for nudging users to follow up.
  bool isStale({int days = 14}) {
    if (!isActionable) return false;
    // A negative threshold is meaningless; never flag an application stale.
    if (days < 0) return false;
    final last = updatedAt ?? appliedDate;
    return DateTime.now().difference(last).inDays > days;
  }

  /// Ordinal round label for the UI, e.g. "Round 1" or "3 rounds".
  String get interviewRoundsLabel {
    if (interviewRounds <= 0) return 'No rounds yet';
    return interviewRounds == 1 ? '1 round' : '$interviewRounds rounds';
  }

  /// True when a resume was attached to this application.
  bool get hasResume => resumeId != null && resumeId!.trim().isNotEmpty;

  /// True when the application was submitted within the last week.
  bool get isFresh => daysSinceApplied <= 7;

  /// The next forward pipeline stage, or null once the application is closed.
  ApplicationStatus? get nextStatus {
    switch (status) {
      case ApplicationStatus.saved:
        return ApplicationStatus.applied;
      case ApplicationStatus.applied:
        return ApplicationStatus.interview;
      case ApplicationStatus.interview:
        return ApplicationStatus.offer;
      case ApplicationStatus.offer:
      case ApplicationStatus.rejected:
      case ApplicationStatus.withdrawn:
        return null;
    }
  }

  /// The previous stage used by undo, or null for saved/terminal states.
  ApplicationStatus? get previousStatus {
    switch (status) {
      case ApplicationStatus.applied:
        return ApplicationStatus.saved;
      case ApplicationStatus.interview:
        return ApplicationStatus.applied;
      case ApplicationStatus.offer:
        return ApplicationStatus.interview;
      case ApplicationStatus.saved:
      case ApplicationStatus.rejected:
      case ApplicationStatus.withdrawn:
        return null;
    }
  }

  /// Case-insensitive match across company, role, location, and notes for
  /// local filtering. A blank query matches every application.
  bool matchesQuery(String query) {
    final needle = query.trim().toLowerCase();
    if (needle.isEmpty) return true;
    final haystack = [
      companyName,
      role,
      location ?? '',
      notes ?? '',
    ].join(' ').toLowerCase();
    return haystack.contains(needle);
  }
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

  /// Parses a backend status value, tolerating surrounding whitespace and
  /// lower-case input. Unknown values degrade to [saved].
  static ApplicationStatus fromJson(String json) =>
      tryParse(json) ?? ApplicationStatus.saved;

  /// Like [fromJson] but returns null for values that do not map to a status.
  static ApplicationStatus? tryParse(String? json) {
    final normalized = json?.trim().toUpperCase();
    if (normalized == null || normalized.isEmpty) return null;
    for (final status in ApplicationStatus.values) {
      if (status.value == normalized) return status;
    }
    return null;
  }

  /// A short human phrase for the status, used in sentence copy and toasts.
  String get actionLabel {
    switch (this) {
      case ApplicationStatus.saved:
        return 'mark as applied';
      case ApplicationStatus.applied:
        return 'move to interview';
      case ApplicationStatus.interview:
        return 'record an offer';
      case ApplicationStatus.offer:
        return 'archive offer';
      case ApplicationStatus.rejected:
        return 'reopen application';
      case ApplicationStatus.withdrawn:
        return 'reopen application';
    }
  }
}
