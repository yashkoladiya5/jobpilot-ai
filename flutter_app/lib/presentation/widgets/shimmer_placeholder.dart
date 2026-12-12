import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:shimmer/shimmer.dart';

/// Theme-aware shimmer skeleton block. Light and dark mode each get tuned
/// base/highlight colors so placeholders stay visible on both surfaces.
class ShimmerPlaceholder extends StatelessWidget {
  final double width;
  final double height;
  final double borderRadius;
  final BoxShape shape;

  const ShimmerPlaceholder({
    super.key,
    required this.width,
    required this.height,
    this.borderRadius = 12,
    this.shape = BoxShape.rectangle,
  });

  const ShimmerPlaceholder.line({
    super.key,
    this.width = double.infinity,
    this.height = 14,
  })  : borderRadius = 6,
        shape = BoxShape.rectangle;

  const ShimmerPlaceholder.circle({
    super.key,
    required double size,
  })  : width = size,
        height = size,
        borderRadius = 0,
        shape = BoxShape.circle;

  /// A headline-then-caption pair used at the top of skeleton cards.
  const ShimmerPlaceholder.heading({super.key})
      : width = 180,
        height = 18,
        borderRadius = 8,
        shape = BoxShape.rectangle;

  /// A short metadata line (dates, tags) that sits under a heading.
  const ShimmerPlaceholder.meta({super.key})
      : width = 96,
        height = 12,
        borderRadius = 6,
        shape = BoxShape.rectangle;

  /// Builds a vertical list of [count] full-width placeholder lines with
  /// consistent gaps, so list skeletons share one spacing convention.
  static Widget lines({
    int count = 3,
    double height = 14,
    double spacing = 10,
    double width = double.infinity,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var index = 0; index < count; index++) ...[
          if (index > 0) SizedBox(height: spacing),
          ShimmerPlaceholder(width: width, height: height),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    // Respect the "remove animations" accessibility preference: a static
    // block avoids a distracting pulse without losing layout stability.
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final block = ExcludeSemantics(
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          color: isDark ? AppColors.darkCardBackground : theme.colorScheme.surface,
          borderRadius:
              shape == BoxShape.circle ? null : BorderRadius.circular(borderRadius),
          shape: shape,
        ),
      ),
    );
    if (reduceMotion) return block;
    return Shimmer.fromColors(
      baseColor: isDark ? AppColors.shimmerBaseDark : AppColors.shimmerBase,
      highlightColor:
          isDark ? AppColors.shimmerHighlightDark : AppColors.shimmerHighlight,
      period: const Duration(milliseconds: 1400),
      child: block,
    );
  }
}
