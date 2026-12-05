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

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Shimmer.fromColors(
      baseColor: isDark ? AppColors.shimmerBaseDark : AppColors.shimmerBase,
      highlightColor:
          isDark ? AppColors.shimmerHighlightDark : AppColors.shimmerHighlight,
      child: Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          color: isDark ? AppColors.darkCardBackground : Colors.white,
          borderRadius:
              shape == BoxShape.circle ? null : BorderRadius.circular(borderRadius),
          shape: shape,
        ),
      ),
    );
  }
}
