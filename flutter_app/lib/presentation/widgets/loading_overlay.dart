import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';

class LoadingOverlay extends StatelessWidget {
  final bool isLoading;
  final Widget child;
  final String? message;

  /// When true the scrim is fully opaque so the underlying content is hidden
  /// (e.g. a blocking sign-out), instead of merely dimmed.
  final bool opaque;

  const LoadingOverlay({
    super.key,
    required this.isLoading,
    required this.child,
    this.message,
    this.opaque = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final theme = Theme.of(context);
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final transitionDuration = reduceMotion
        ? Duration.zero
        : const Duration(milliseconds: 200);
    return Stack(
      children: [
        ExcludeSemantics(excluding: isLoading, child: child),
        IgnorePointer(
          ignoring: !isLoading,
          child: ExcludeSemantics(
            excluding: !isLoading,
            child: Semantics(
              container: true,
              scopesRoute: true,
              namesRoute: true,
              explicitChildNodes: true,
              label: message ?? 'Loading',
              child: AnimatedOpacity(
                opacity: isLoading ? 1.0 : 0.0,
                duration: transitionDuration,
                child: AnimatedScale(
                  scale: isLoading ? 1.0 : 0.9,
                  duration: transitionDuration,
                  // Halt the spinner ticker while the overlay is faded out;
                  // an invisible progress indicator would otherwise repaint
                  // forever in the background.
                  child: TickerMode(
                    enabled: isLoading,
                    child: Container(
                      color: opaque
                          ? (isDark
                              ? AppColors.darkBackground
                              : AppColors.surface)
                          : (isDark
                              ? AppColors.scrimDark
                              : AppColors.scrimLight),
                      child: Center(
                        child: Card(
                          elevation: 8,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 32,
                              vertical: 24,
                            ),
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Semantics(
                                  label: 'Loading',
                                  liveRegion: true,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 3,
                                    color: theme.colorScheme.primary,
                                    semanticsLabel: message ?? 'Loading',
                                  ),
                                ),
                                if (message != null) ...[
                                  const SizedBox(height: 20),
                                  AnimatedSwitcher(
                                    duration: reduceMotion
                                        ? Duration.zero
                                        : const Duration(milliseconds: 250),
                                    child: Text(
                                      message!,
                                      key: ValueKey(message),
                                      textAlign: TextAlign.center,
                                      style: theme.textTheme.bodyMedium
                                          ?.copyWith(
                                            fontWeight: FontWeight.w600,
                                            color: theme.colorScheme.primary,
                                            letterSpacing: 0.5,
                                          ),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
