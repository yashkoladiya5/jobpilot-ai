import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';

class LoadingOverlay extends StatelessWidget {
  final bool isLoading;
  final Widget child;
  final String? message;

  /// When true the scrim is fully opaque so the underlying content is hidden
  /// (e.g. a blocking sign-out), instead of merely dimmed.
  final bool opaque;

  /// Optional handler for taps on the scrim while the overlay is blocking.
  final VoidCallback? onBarrierTap;

  const LoadingOverlay({
    super.key,
    required this.isLoading,
    required this.child,
    this.message,
    this.opaque = false,
    this.onBarrierTap,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final theme = Theme.of(context);
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final transitionDuration = reduceMotion
        ? Duration.zero
        : const Duration(milliseconds: 200);
    final scrimColor = opaque
        ? (isDark ? AppColors.darkBackground : AppColors.surface)
        : (isDark ? AppColors.scrimDark : AppColors.scrimLight);
    return Stack(
      children: [
        RepaintBoundary(
          child: ExcludeSemantics(
            excluding: isLoading,
            child: ExcludeFocus(excluding: isLoading, child: child),
          ),
        ),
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
              child: FocusTraversalGroup(
                descendantsAreFocusable: isLoading,
                child: FocusScope(
                  canRequestFocus: isLoading,
                  autofocus: isLoading,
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
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTap: onBarrierTap,
                          child: Container(
                            color: scrimColor,
                            // Scroll instead of overflowing when the
                            // overlay appears on a short viewport (landscape
                            // phone, split screen, or large text scale).
                            child: Center(
                              child: SingleChildScrollView(
                                padding: const EdgeInsets.all(24),
                                child: Card(
                                  elevation: 8,
                                  color: theme.colorScheme.surface,
                                  surfaceTintColor: Colors.transparent,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                    side: BorderSide(color: theme.dividerColor),
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 28,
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
                                          child: ConstrainedBox(
                                            constraints: const BoxConstraints(
                                              maxWidth: 260,
                                            ),
                                            child: Text(
                                              message!,
                                              key: ValueKey(message),
                                              textAlign: TextAlign.center,
                                              softWrap: true,
                                              style: theme.textTheme.bodyMedium?.copyWith(
                                                fontWeight: FontWeight.w600,
                                                color: theme.colorScheme.onSurface,
                                                letterSpacing: 0.2,
                                                height: 1.35,
                                              ),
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
              ),
            ),
          ),
        ),
      ],
    );
  }
}
