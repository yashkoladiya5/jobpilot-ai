import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

class StatusChip extends StatelessWidget {
  final ApplicationStatus status;

  /// Drops the leading icon; useful in dense table rows where space is tight.
  final bool showIcon;

  const StatusChip({
    super.key,
    required this.status,
    this.showIcon = true,
  });

  @override
  Widget build(BuildContext context) {
    final config = _getStatusConfig(status, Theme.of(context).brightness);
    return Semantics(
      container: true,
      label: 'Application status: ${status.label}',
      child: Tooltip(
        message: status.description,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          decoration: BoxDecoration(
            color: config.backgroundColor,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: config.textColor.withValues(alpha: 0.25)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (showIcon) ...[
                Icon(status.icon, size: 13, color: config.textColor),
                const SizedBox(width: 4),
              ],
              Text(
                status.label,
                style: TextStyle(
                  color: config.textColor,
                  fontSize: 12,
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
          backgroundColor: dark
              ? AppColors.darkDivider
              : AppColors.neutral100,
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
          textColor: dark ? AppColors.warningLight : AppColors.warningStrong,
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

  Color get color {
    switch (this) {
      case ApplicationStatus.saved:
        return const Color(0xFF616161);
      case ApplicationStatus.applied:
        return const Color(0xFF1565C0);
      case ApplicationStatus.interview:
        return const Color(0xFFE65100);
      case ApplicationStatus.offer:
        return const Color(0xFF2E7D32);
      case ApplicationStatus.rejected:
        return const Color(0xFFC62828);
      case ApplicationStatus.withdrawn:
        return const Color(0xFF7B1FA2);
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
