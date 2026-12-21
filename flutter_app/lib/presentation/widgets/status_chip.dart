import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

class StatusChip extends StatelessWidget {
  final ApplicationStatus status;

  /// Drops the leading icon; useful in dense table rows where space is tight.
  final bool showIcon;

  /// Uses the compact padding/typography for filter chips and table cells.
  final bool dense;

  /// Short alternative label used only when [dense] is true, for table cells
  /// where the full status label does not fit. Accessibility labels still use
  /// the full status name.
  final String? compactLabel;

  const StatusChip({
    super.key,
    required this.status,
    this.showIcon = true,
    this.dense = false,
    this.compactLabel,
  });

  /// Warning ink dark enough to keep AA contrast on the light warning
  /// container while [AppColors.warningStrong] is tuned for larger surfaces.
  static const Color _warningInk = Color(0xFFB23B00);

  @override
  Widget build(BuildContext context) {
    final config = _getStatusConfig(status, Theme.of(context).brightness);
    final label = dense ? compactLabel ?? status.label : status.label;
    // Dense chips sit in fixed-width table cells and filter rows; cap the
    // text scaler so large accessibility settings cannot break the layout.
    final textScaler = dense
        ? MediaQuery.textScalerOf(context).clamp(
            minScaleFactor: 0.9,
            maxScaleFactor: 1.2,
          )
        : MediaQuery.textScalerOf(context);
    return Semantics(
      container: true,
      excludeSemantics: true,
      label: 'Application status: ${status.label}. ${status.description}',
      child: Tooltip(
        message: status.description,
        excludeFromSemantics: true,
        child: Container(
          padding: EdgeInsets.symmetric(
            horizontal: dense ? 8 : 12,
            vertical: dense ? 2 : 4,
          ),
          decoration: BoxDecoration(
            color: config.backgroundColor,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: config.textColor.withValues(alpha: 0.3)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (showIcon) ...[
                Icon(
                  status.icon,
                  size: dense ? 11 : 13,
                  color: config.textColor,
                ),
                SizedBox(width: dense ? 3 : 4),
              ],
              Text(
                label,
                maxLines: 1,
                softWrap: false,
                overflow: TextOverflow.ellipsis,
                textScaler: textScaler,
                style: TextStyle(
                  color: config.textColor,
                  fontSize: dense ? 11 : 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  _StatusConfig _getStatusConfig(
    ApplicationStatus status,
    Brightness brightness,
  ) {
    final dark = brightness == Brightness.dark;
    switch (status) {
      case ApplicationStatus.saved:
        return _StatusConfig(
          backgroundColor: dark ? AppColors.darkDivider : AppColors.neutral100,
          textColor: dark ? AppColors.darkTextSecondary : AppColors.neutral800,
        );
      case ApplicationStatus.applied:
        return _StatusConfig(
          backgroundColor: dark
              ? AppColors.darkInfoContainer
              : AppColors.infoContainer,
          textColor: dark ? AppColors.infoLight : AppColors.primary,
        );
      case ApplicationStatus.interview:
        return _StatusConfig(
          backgroundColor: dark
              ? AppColors.darkWarningContainer
              : AppColors.warningContainer,
          textColor: dark ? AppColors.warningLight : _warningInk,
        );
      case ApplicationStatus.offer:
        return _StatusConfig(
          backgroundColor: dark
              ? AppColors.darkSuccessContainer
              : AppColors.successContainer,
          textColor: dark ? AppColors.successLight : AppColors.successStrong,
        );
      case ApplicationStatus.rejected:
        return _StatusConfig(
          backgroundColor: dark
              ? AppColors.darkErrorContainer
              : AppColors.errorContainer,
          textColor: dark ? AppColors.errorLight : AppColors.errorStrong,
        );
      case ApplicationStatus.withdrawn:
        return _StatusConfig(
          backgroundColor: dark
              ? AppColors.darkWithdrawnContainer
              : AppColors.withdrawnContainer,
          textColor: dark ? AppColors.darkWithdrawn : AppColors.withdrawnStrong,
        );
    }
  }
}

class _StatusConfig {
  final Color backgroundColor;
  final Color textColor;

  const _StatusConfig({required this.backgroundColor, required this.textColor});
}

extension ApplicationStatusExtensions on ApplicationStatus {
  IconData get icon {
    switch (this) {
      case ApplicationStatus.saved:
        return Icons.bookmark_outline;
      case ApplicationStatus.applied:
        return Icons.send_outlined;
      case ApplicationStatus.interview:
        return Icons.record_voice_over_outlined;
      case ApplicationStatus.offer:
        return Icons.emoji_events_outlined;
      case ApplicationStatus.rejected:
        return Icons.cancel_outlined;
      case ApplicationStatus.withdrawn:
        return Icons.undo_outlined;
    }
  }

  bool get isCompleted {
    return this == ApplicationStatus.offer ||
        this == ApplicationStatus.rejected ||
        this == ApplicationStatus.withdrawn;
  }

  bool get isActive {
    return this == ApplicationStatus.applied ||
        this == ApplicationStatus.interview;
  }

  String get description {
    switch (this) {
      case ApplicationStatus.saved:
        return 'Bookmarked role you have not applied to yet';
      case ApplicationStatus.applied:
        return 'Application submitted and awaiting a response';
      case ApplicationStatus.interview:
        return 'Interview stage in progress';
      case ApplicationStatus.offer:
        return 'Offer received from this company';
      case ApplicationStatus.rejected:
        return 'Application was rejected by the company';
      case ApplicationStatus.withdrawn:
        return 'You withdrew from this application';
    }
  }

  String get label {
    switch (this) {
      case ApplicationStatus.saved:
        return 'Saved';
      case ApplicationStatus.applied:
        return 'Applied';
      case ApplicationStatus.interview:
        return 'Interview';
      case ApplicationStatus.offer:
        return 'Offer';
      case ApplicationStatus.rejected:
        return 'Rejected';
      case ApplicationStatus.withdrawn:
        return 'Withdrawn';
    }
  }
}
