import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';

class StatsCard extends StatelessWidget {
  final IconData icon;
  final Color iconBackgroundColor;
  final String number;
  final String label;
  final String? tooltipMessage;
  final Widget? trailingIcon;
  final VoidCallback? onTap;
  final bool expand;
  final String? delta;
  final bool deltaPositive;

  /// Optional supporting copy shown under [label], e.g. "vs. last week".
  final String? subtitle;

  /// Optional skeleton state that hides the values and shows placeholders
  /// while stats are loading, keeping the card's footprint stable.
  final bool isLoading;

  const StatsCard({
    super.key,
    required this.icon,
    required this.iconBackgroundColor,
    required this.number,
    required this.label,
    this.tooltipMessage,
    this.trailingIcon,
    this.onTap,
    this.expand = false,
    this.delta,
    this.deltaPositive = true,
    this.subtitle,
    this.isLoading = false,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final onSurface = theme.colorScheme.onSurface;
    final secondaryText = theme.colorScheme.onSurfaceVariant;
    final deltaColor = AppColors.deltaColorFor(
      theme.brightness,
      positive: deltaPositive,
    );
    if (isLoading) {
      return Semantics(
        container: true,
        label: 'Loading $label',
        child: ExcludeSemantics(
          child: Card(
            margin: EdgeInsets.zero,
            elevation: 1,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
            ),
            child: SizedBox(
              width: expand ? double.infinity : 156,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const ShimmerPlaceholder(
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                    ),
                    const SizedBox(height: 12),
                    const ShimmerPlaceholder(
                      width: 64,
                      height: 22,
                      borderRadius: 6,
                    ),
                    const SizedBox(height: 8),
                    const ShimmerPlaceholder(
                      width: 100,
                      height: 12,
                      borderRadius: 6,
                    ),
                    if (subtitle != null) ...[
                      const SizedBox(height: 6),
                      const ShimmerPlaceholder(
                        width: 72,
                        height: 10,
                        borderRadius: 5,
                      ),
                    ],
                    if (delta != null) ...[
                      const SizedBox(height: 6),
                      const ShimmerPlaceholder(
                        width: 56,
                        height: 10,
                        borderRadius: 5,
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      );
    }
    final semanticLabel = [
      '$label: $number',
      if (subtitle != null && subtitle!.trim().isNotEmpty) subtitle!.trim(),
      if (tooltipMessage != null && tooltipMessage!.trim().isNotEmpty)
        tooltipMessage!.trim(),
      if (delta != null) '${deltaPositive ? 'up' : 'down'} $delta',
    ].join(', ');
    return Tooltip(
      message: tooltipMessage ?? label,
      waitDuration: const Duration(milliseconds: 500),
      // The composed Semantics label below already includes the tooltip copy,
      // so the tooltip must not add a second announcement.
      excludeFromSemantics: true,
      child: Semantics(
        container: true,
        label: semanticLabel,
        hint: onTap != null ? 'Tap for details' : null,
        button: onTap != null,
        // The composed label above is more useful than the raw child text,
        // which would otherwise be announced twice by screen readers.
        excludeSemantics: true,
        child: Card(
          margin: EdgeInsets.zero,
          elevation: 1,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(12),
            hoverColor: theme.colorScheme.primary.withValues(alpha: 0.04),
            focusColor: theme.colorScheme.primary.withValues(alpha: 0.08),
            mouseCursor: onTap != null
                ? SystemMouseCursors.click
                : MouseCursor.defer,
            child: Container(
              width: expand ? double.infinity : 156,
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: iconBackgroundColor.withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Icon(icon, color: iconBackgroundColor, size: 24),
                      ),
                      ?trailingIcon,
                    ],
                  ),
                  const SizedBox(height: 12),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      number,
                      style: theme.textTheme.headlineMedium?.copyWith(
                        fontWeight: FontWeight.bold,
                        color: onSurface,
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    label,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: secondaryText,
                      fontWeight: FontWeight.w500,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  if (subtitle != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle!,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: secondaryText,
                        height: 1.3,
                      ),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                  if (delta != null) ...[
                    const SizedBox(height: 6),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ExcludeSemantics(
                          child: Icon(
                            deltaPositive
                                ? Icons.trending_up_rounded
                                : Icons.trending_down_rounded,
                            size: 14,
                            color: deltaColor,
                          ),
                        ),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            delta!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            semanticsLabel:
                                '${deltaPositive ? 'Up' : 'Down'} $delta',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: deltaColor,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
