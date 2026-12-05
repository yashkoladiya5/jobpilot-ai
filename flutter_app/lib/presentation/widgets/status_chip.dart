import 'package:flutter/material.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

class StatusChip extends StatelessWidget {
  final ApplicationStatus status;

  const StatusChip({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final config = _getStatusConfig(status, Theme.of(context).brightness);
    return Semantics(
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
              Icon(status.icon, size: 13, color: config.textColor),
              const SizedBox(width: 4),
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
              ? const Color(0xFF37474F)
              : const Color(0xFFF5F5F5),
          textColor: dark ? const Color(0xFFCFD8DC) : const Color(0xFF424242),
        );
      case ApplicationStatus.applied:
        return _StatusConfig(
          backgroundColor: dark
              ? const Color(0xFF0D3057)
              : const Color(0xFFE3F2FD),
          textColor: dark ? const Color(0xFF90CAF9) : const Color(0xFF1565C0),
        );
      case ApplicationStatus.interview:
        return _StatusConfig(
          backgroundColor: dark
              ? const Color(0xFF4E2A00)
              : const Color(0xFFFFF3E0),
          textColor: dark ? const Color(0xFFFFCC80) : const Color(0xFFE65100),
        );
      case ApplicationStatus.offer:
        return _StatusConfig(
          backgroundColor: dark
              ? const Color(0xFF1B3D1F)
              : const Color(0xFFE8F5E9),
          textColor: dark ? const Color(0xFFA5D6A7) : const Color(0xFF2E7D32),
        );
      case ApplicationStatus.rejected:
        return _StatusConfig(
          backgroundColor: dark
              ? const Color(0xFF4A1C1E)
              : const Color(0xFFFFEBEE),
          textColor: dark ? const Color(0xFFEF9A9A) : const Color(0xFFC62828),
        );
      case ApplicationStatus.withdrawn:
        return _StatusConfig(
          backgroundColor: dark
              ? const Color(0xFF322252)
              : const Color(0xFFEDE7F6),
          textColor: dark ? const Color(0xFFB39DDB) : const Color(0xFF512DA8),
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
