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

  /// A card-shaped skeleton that mirrors the app's default card footprint so
  /// loading layouts do not jump when real content arrives.
  static Widget card({
    double width = double.infinity,
    double height = 96,
    double borderRadius = 12,
    EdgeInsetsGeometry padding = const EdgeInsets.all(16),
    bool showContent = true,
  }) {
    return _SkeletonCard(
      width: width,
      height: height,
      borderRadius: borderRadius,
      padding: padding,
      showContent: showContent,
    );
  }

  /// A wrapped grid of card skeletons for dashboards and analytics panels,
  /// mirroring [card] so real content can swap in without layout jumps.
  static Widget grid({
    int count = 4,
    double width = 160,
    double height = 96,
    double spacing = 12,
  }) {
    return Wrap(
      spacing: spacing,
      runSpacing: spacing,
      children: [
        for (var index = 0; index < count; index++)
          card(width: width, height: height),
      ],
    );
  }

  /// A stacked list of card skeletons with a leading avatar and two lines,
  /// used for resume, application, and notification lists.
  static Widget list({
    int count = 3,
    double itemHeight = 72,
    double spacing = 8,
    EdgeInsetsGeometry padding = EdgeInsets.zero,
  }) {
    return _SkeletonList(
      count: count,
      itemHeight: itemHeight,
      spacing: spacing,
      padding: padding,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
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
    return _withShimmer(context, block);
  }
}

Widget _withShimmer(BuildContext context, Widget child) {
  final isDark = Theme.of(context).brightness == Brightness.dark;
  final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
  if (reduceMotion) return child;
  return Shimmer.fromColors(
    baseColor: isDark ? AppColors.shimmerBaseDark : AppColors.shimmerBase,
    highlightColor:
        isDark ? AppColors.shimmerHighlightDark : AppColors.shimmerHighlight,
    period: const Duration(milliseconds: 1400),
    child: child,
  );
}

class _SkeletonCard extends StatelessWidget {
  final double width;
  final double height;
  final double borderRadius;
  final EdgeInsetsGeometry padding;
  final bool showContent;

  const _SkeletonCard({
    required this.width,
    required this.height,
    required this.borderRadius,
    required this.padding,
    required this.showContent,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final fill = theme.colorScheme.surface;
    final card = Container(
      width: width,
      height: height,
      padding: padding,
      decoration: BoxDecoration(
        color: fill,
        borderRadius: BorderRadius.circular(borderRadius),
        border: Border.all(color: theme.dividerColor),
      ),
      child: showContent
          ? Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 132,
                  height: 16,
                  decoration: BoxDecoration(
                    color: fill,
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  width: 84,
                  height: 12,
                  decoration: BoxDecoration(
                    color: fill,
                    borderRadius: BorderRadius.circular(6),
                  ),
                ),
              ],
            )
          : null,
    );
    return ExcludeSemantics(child: _withShimmer(context, card));
  }
}

class _SkeletonList extends StatelessWidget {
  final int count;
  final double itemHeight;
  final double spacing;
  final EdgeInsetsGeometry padding;

  const _SkeletonList({
    required this.count,
    required this.itemHeight,
    required this.spacing,
    required this.padding,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final fill = theme.colorScheme.surface;
    final radius = BorderRadius.circular(12);
    return ExcludeSemantics(
      child: _withShimmer(
        context,
        Padding(
          padding: padding,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (var index = 0; index < count; index++) ...[
                if (index > 0) SizedBox(height: spacing),
                Container(
                  height: itemHeight,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: fill,
                    borderRadius: radius,
                    border: Border.all(color: theme.dividerColor),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: fill,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Container(
                              width: double.infinity,
                              height: 14,
                              decoration: BoxDecoration(
                                color: fill,
                                borderRadius: BorderRadius.circular(6),
                              ),
                            ),
                            const SizedBox(height: 8),
                            FractionallySizedBox(
                              widthFactor: 0.6,
                              alignment: Alignment.centerLeft,
                              child: Container(
                                height: 10,
                                decoration: BoxDecoration(
                                  color: fill,
                                  borderRadius: BorderRadius.circular(5),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
