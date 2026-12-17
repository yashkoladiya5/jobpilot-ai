import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';

class ResumeCard extends StatelessWidget {
  final Resume resume;
  final VoidCallback? onDelete;
  final VoidCallback? onTap;
  final VoidCallback? onSetPrimary;

  const ResumeCard({
    super.key,
    required this.resume,
    this.onDelete,
    this.onTap,
    this.onSetPrimary,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final onSurface = theme.colorScheme.onSurface;
    final isPrimary = resume.isPrimary ?? false;
    final mimeType = resume.mimeType?.toLowerCase() ?? '';
    final isPdf = mimeType.contains('pdf');

    final subtitle = _buildSubtitle();
    return Semantics(
      button: onTap != null,
      label: 'Resume ${resume.fileName}'
          '${isPrimary ? ', primary resume' : ''}'
          '${subtitle.isNotEmpty ? '. $subtitle' : ''}',
      hint: onTap != null ? 'Double tap to set as the primary resume' : null,
      child: Card(
        margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
            child: Row(
              children: [
                _buildFileIcon(isPdf, theme),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        resume.fileName,
                        style: theme.textTheme.bodyLarge?.copyWith(
                          fontWeight: FontWeight.w500,
                          color: onSurface,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (mimeType.isEmpty) ...[
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Icon(
                              Icons.warning_amber_rounded,
                              size: 14,
                              color: theme.brightness == Brightness.dark
                                  ? AppColors.darkWarning
                                  : AppColors.warning,
                            ),
                            const SizedBox(width: 4),
                            Flexible(
                              child: Text(
                                'File type unavailable for analysis',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: theme.brightness == Brightness.dark
                                      ? AppColors.darkWarning
                                      : AppColors.warningStrong,
                                ),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ],
                      const SizedBox(height: 4),
                      Text(
                        subtitle,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: onSurface.withValues(alpha: 0.6),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                if (isPrimary) _buildPrimaryBadge(theme) else _buildActions(theme),
              ],
            ),
          ),
        ),
      ),
    );
  }

  static const Set<String> _analyzableMimeTypes = {
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
  };

  /// True when the upload carries a recognizable document type. Analysis
  /// requires a parseable type, so screens can warn before the user starts.
  static bool isAnalyzable(Resume resume) {
    final mimeType = resume.mimeType?.trim().toLowerCase() ?? '';
    if (_analyzableMimeTypes.contains(mimeType)) return true;
    return resume.isSupportedType;
  }

  /// Only renders actions that actually have a handler, so a read-only card
  /// never shows disabled-looking icon buttons that do nothing when tapped.
  Widget _buildActions(ThemeData theme) {
    final hasSetPrimary = onSetPrimary != null || onTap != null;
    if (!hasSetPrimary && onDelete == null) return const SizedBox.shrink();
    final isDark = theme.brightness == Brightness.dark;
    final warningColor = isDark ? AppColors.darkWarning : AppColors.warning;
    final errorColor = isDark ? AppColors.errorLight : AppColors.error;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (hasSetPrimary)
          IconButton(
            onPressed: onSetPrimary ?? onTap,
            icon: const Icon(Icons.star_border),
            color: warningColor,
            tooltip: 'Set as primary',
          ),
        if (onDelete != null)
          IconButton(
            onPressed: onDelete,
            icon: const Icon(Icons.delete_outline),
            color: errorColor,
            tooltip: 'Delete resume',
          ),
      ],
    );
  }

  Widget _buildFileIcon(bool isPdf, ThemeData theme) {
    final isDark = theme.brightness == Brightness.dark;
    final accent = isPdf
        ? (isDark ? AppColors.errorLight : AppColors.error)
        : theme.colorScheme.primary;
    return Container(
      width: 44,
      height: 44,
      decoration: BoxDecoration(
        color: accent.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Icon(
        isPdf ? Icons.picture_as_pdf : Icons.description_outlined,
        color: accent,
        size: 24,
      ),
    );
  }

  Widget _buildPrimaryBadge(ThemeData theme) {
    final successColor = theme.brightness == Brightness.dark
        ? AppColors.darkSuccess
        : AppColors.successStrong;
    return Tooltip(
      message: 'This resume will be used as default for applications',
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: successColor.withValues(alpha: 0.1),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: successColor.withValues(alpha: 0.3)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.check_circle, size: 14, color: successColor),
            const SizedBox(width: 4),
            Text(
              'Primary',
              style: theme.textTheme.labelSmall?.copyWith(
                color: successColor,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }

  String _buildSubtitle() {
    final parts = <String>[];
    final typeLabel = _fileTypeLabel();
    if (typeLabel != null) parts.add(typeLabel);
    final size = _formatFileSize(resume.fileSize);
    if (size.isNotEmpty) parts.add(size);
    final uploaded = _relativeUploadDate(resume.createdAt);
    if (uploaded != null) parts.add(uploaded);
    return parts.join(' · ');
  }

  String? _relativeUploadDate(DateTime? createdAt) {
    if (createdAt == null) return null;
    final diff = DateTime.now().difference(createdAt);
    // A server clock running slightly ahead would otherwise produce
    // "Uploaded -1h ago"; treat future timestamps as just uploaded.
    if (diff.isNegative) return 'Uploaded just now';
    if (diff.inDays >= 30) {
      return DateFormat('MMM dd, yyyy').format(createdAt);
    }
    if (diff.inDays >= 1) return 'Uploaded ${diff.inDays}d ago';
    if (diff.inHours >= 1) return 'Uploaded ${diff.inHours}h ago';
    return 'Uploaded just now';
  }

  String? _fileTypeLabel() {
    final mimeType = resume.mimeType?.toLowerCase() ?? '';
    if (mimeType.contains('pdf')) return 'PDF';
    if (mimeType.contains('docx') ||
        mimeType.contains('openxmlformats-officedocument')) {
      return 'DOCX';
    }
    if (mimeType.contains('msword') || mimeType.contains('word')) {
      return 'DOC';
    }
    if (mimeType.contains('text') || mimeType.contains('plain')) return 'TXT';
    // Fall back to the file extension when the MIME type is missing or
    // generic (e.g. application/octet-stream).
    final name = resume.fileName.toLowerCase();
    final dot = name.lastIndexOf('.');
    if (dot >= 0 && dot < name.length - 1) {
      return name.substring(dot + 1).toUpperCase();
    }
    return null;
  }

  String _formatFileSize(int? bytes) {
    if (bytes == null || bytes <= 0) return '';
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    if (bytes < 1024 * 1024 * 1024) {
      return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
    }
    return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(1)} GB';
  }
}
