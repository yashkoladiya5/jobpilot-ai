import 'package:freezed_annotation/freezed_annotation.dart';
part 'resume.freezed.dart';
part 'resume.g.dart';

/// Represents an uploaded resume file associated with a user.
/// Contains metadata about the file such as size, type, and primary status.
@freezed
class Resume with _$Resume {
  const Resume._(); // Added for custom getters

  /// Factory constructor for generating a Resume instance.
  const factory Resume({
    required String id,
    required String userId,
    required String fileName,
    required String filePath,
    int? fileSize,
    String? mimeType,
    bool? isPrimary,
    DateTime? createdAt,
  }) = _Resume;

  factory Resume.fromJson(Map<String, dynamic> json) => _$ResumeFromJson(json);

  /// Returns the extension of the file name, in lowercase.
  /// Blank when the file name has no usable extension.
  String get fileExtension {
    final name = fileName.trim();
    final dot = name.lastIndexOf('.');
    if (dot <= 0 || dot == name.length - 1) return '';
    return name.substring(dot + 1).toLowerCase();
  }

  /// True when the file is one of the formats the backend accepts.
  bool get isSupportedType =>
      const {'pdf', 'doc', 'docx', 'txt'}.contains(fileExtension);

  /// True when the backend reported a usable, positive file size.
  bool get hasKnownSize => fileSize != null && fileSize! > 0;

  /// True when this resume can be used for AI matching workflows.
  bool get isAiReady => (isPrimary ?? false) && isSupportedType;

  /// Formats the file size into a readable string (B/KB/MB/GB).
  String get formattedSize {
    final bytes = fileSize;
    if (bytes == null || bytes <= 0) return 'Unknown Size';
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    if (bytes < 1024 * 1024 * 1024) {
      return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
    }
    return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(1)} GB';
  }

  /// Short label like "PDF · 1.2 MB" for card subtitles.
  String get typeAndSizeLabel {
    final parts = <String>[
      if (fileExtension.isNotEmpty) fileExtension.toUpperCase(),
      if (hasKnownSize) formattedSize,
    ];
    return parts.join(' · ');
  }

  /// True when the file is a PDF.
  bool get isPdf => fileExtension == 'pdf';

  /// True when the file is a Word document (.doc or .docx).
  bool get isWordDocument =>
      fileExtension == 'doc' || fileExtension == 'docx';

  /// File name without its extension, falling back to the full name when no
  /// usable extension is present.
  String get displayName {
    final name = fileName.trim();
    final dot = name.lastIndexOf('.');
    if (dot <= 0) return name;
    return name.substring(0, dot);
  }

  /// Size in whole kilobytes (rounded up) for compact badges.
  int get sizeInKb => hasKnownSize ? (fileSize! / 1024).ceil() : 0;

  /// True when the upload fits under [maxBytes]. Unknown sizes are allowed so
  /// legacy rows without metadata are not blocked from analysis.
  bool isWithinSizeLimit([int maxBytes = 10 * 1024 * 1024]) =>
      fileSize == null || fileSize! <= maxBytes;

  /// Uppercase extension label for chips, empty when unknown.
  String get extensionLabel => fileExtension.toUpperCase();
}
