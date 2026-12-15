import 'package:flutter/material.dart';

/// A centralized location for all the colors used in the application.
class AppColors {
  AppColors._();

  // Primary branding colors
  static const Color primary = Color(0xFF1565C0);
  static const Color primaryLight = Color(0xFF1E88E5);
  static const Color primaryDark = Color(0xFF0D47A1);
  static const Color secondary = Color(0xFF26A69A);
  static const Color secondaryLight = Color(0xFF4DB6AC);
  static const Color secondaryDark = Color(0xFF00897B);
  // Background and surface colors
  static const Color background = Color(0xFFF5F7FA);
  static const Color surface = Color(0xFFFFFFFF);
  static const Color error = Color(0xFFD32F2F);
  static const Color warning = Color(0xFFF57C00);
  static const Color success = Color(0xFF388E3C);
  static const Color textPrimary = Color(0xFF212121);
  static const Color textSecondary = Color(0xFF757575);
  static const Color textHint = Color(0xFFBDBDBD);
  static const Color divider = Color(0xFFE0E0E0);
  static const Color cardBackground = Color(0xFFFFFFFF);
  static const Color scaffoldBackground = Color(0xFFF5F7FA);

  // Informational colors
  static const Color info = Color(0xFF1976D2);
  static const Color infoLight = Color(0xFF64B5F6);

  // Neutral grays for detailed UI elements
  static const Color neutral100 = Color(0xFFF5F5F5);
  static const Color neutral200 = Color(0xFFEEEEEE);
  static const Color neutral300 = Color(0xFFE0E0E0);
  static const Color neutral400 = Color(0xFFBDBDBD);
  static const Color neutral500 = Color(0xFF9E9E9E);
  static const Color neutral600 = Color(0xFF757575);
  static const Color neutral700 = Color(0xFF616161);
  static const Color neutral800 = Color(0xFF424242);

  // Dark theme palette
  static const Color darkBackground = Color(0xFF121417);
  static const Color darkSurface = Color(0xFF1C1F24);
  static const Color darkCardBackground = Color(0xFF23272E);
  static const Color darkTextPrimary = Color(0xFFF5F6F8);
  static const Color darkTextSecondary = Color(0xFFA2A9B0);
  static const Color darkDivider = Color(0xFF2E333B);

  // Semantic tinted variants for status surfaces and gradients
  static const Color successLight = Color(0xFFA5D6A7);
  static const Color warningLight = Color(0xFFFFCC80);
  static const Color errorLight = Color(0xFFEF9A9A);
  static const Color onPrimary = Color(0xFFFFFFFF);

  // Container tints for banners, badges and status surfaces. Kept in sync with
  // the light/dark pairs used by StatusChip so ad-hoc color literals can be
  // replaced with a single source of truth.
  static const Color successContainer = Color(0xFFE8F5E9);
  static const Color warningContainer = Color(0xFFFFF3E0);
  static const Color errorContainer = Color(0xFFFFEBEE);
  static const Color infoContainer = Color(0xFFE3F2FD);
  static const Color withdrawnContainer = Color(0xFFEDE7F6);
  static const Color darkSuccessContainer = Color(0xFF1B3D1F);
  static const Color darkWarningContainer = Color(0xFF4E2A00);
  static const Color darkErrorContainer = Color(0xFF4A1C1E);
  static const Color darkInfoContainer = Color(0xFF0D3057);
  static const Color darkWithdrawnContainer = Color(0xFF322252);

  // Strong foreground colors for the same status surfaces.
  static const Color successStrong = Color(0xFF2E7D32);
  static const Color warningStrong = Color(0xFFE65100);
  static const Color errorStrong = Color(0xFFC62828);
  static const Color withdrawnStrong = Color(0xFF512DA8);
  static const Color darkWithdrawn = Color(0xFFB39DDB);

  // Tinted confirmation/notice surfaces for success and informational
  // banners. The on* values are chosen for WCAG AA contrast against their own
  // container in the matching brightness.
  static const Color successBanner = Color(0xFFEDF7EE);
  static const Color darkSuccessBanner = Color(0xFF17351C);
  static const Color onSuccessBanner = Color(0xFF1B5E20);
  static const Color onDarkSuccessBanner = Color(0xFFB9E8BC);
  static const Color noticeBanner = Color(0xFFEFF6FF);
  static const Color darkNoticeBanner = Color(0xFF10233A);
  static const Color onNoticeBanner = Color(0xFF0D47A1);
  static const Color onDarkNoticeBanner = Color(0xFFAECBFA);

  // Muted foreground aliases and low-emphasis overlays.
  static const Color textMuted = Color(0xFF9E9E9E);
  static const Color darkTextMuted = Color(0xFF8B939C);
  static const Color disabled = Color(0xFFBDBDBD);
  static const Color overlayLight = Color(0x0A000000);
  static const Color overlayDark = Color(0x14FFFFFF);

  // Dark-mode semantic variants tuned for dark surfaces
  static const Color darkSuccess = Color(0xFF81C784);
  static const Color darkWarning = Color(0xFFFFB74D);
  static const Color darkInfo = Color(0xFF64B5F6);

  // Scrim used behind dialogs, sheets and overlays
  static const Color scrimLight = Color(0x52000000);
  static const Color scrimDark = Color(0x8A000000);

  // Text selection tints matched to the active brand color so selection
  // handles and highlights stay consistent across light and dark surfaces.
  static const Color selectionLight = Color(0x331565C0);
  static const Color selectionDark = Color(0x551E88E5);

  // Shimmer placeholder colors for loading skeletons
  static const Color shimmerBase = Color(0xFFE8EBF0);
  static const Color shimmerHighlight = Color(0xFFF8FAFC);
  static const Color shimmerBaseDark = Color(0xFF2A2F37);
  static const Color shimmerHighlightDark = Color(0xFF3A404B);

  /// Gradient applied to primary hero sections and branded headers.
  static const LinearGradient primaryGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [primary, primaryLight],
  );

  /// Gradient applied to secondary accents such as progress banners.
  static const LinearGradient secondaryGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [secondary, secondaryLight],
  );

  /// Neutral fade used behind section headers and dialog scroll edges so
  /// content dissolves into the surface instead of ending at a hard line.
  static const LinearGradient surfaceFade = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [Color(0x00FFFFFF), Color(0x00FFFFFF)],
  );

  /// Returns the page background for the active [brightness]; keeps
  /// ad-hoc `isDark ? a : b` pairs out of screens.
  static Color backgroundFor(Brightness brightness) =>
      brightness == Brightness.dark ? darkBackground : background;

  /// Returns the card/surface fill for the active [brightness].
  static Color surfaceFor(Brightness brightness) =>
      brightness == Brightness.dark ? darkSurface : surface;

  /// Returns the primary text color with the correct contrast per [brightness].
  static Color textPrimaryFor(Brightness brightness) =>
      brightness == Brightness.dark ? darkTextPrimary : textPrimary;

  /// Returns the secondary text color with the correct contrast per
  /// [brightness], used for helper copy and metadata rows.
  static Color textSecondaryFor(Brightness brightness) =>
      brightness == Brightness.dark ? darkTextSecondary : textSecondary;

  /// Semantic color for a 0–100 AI score (match, ATS, interview readiness).
  /// Dark surfaces use the lighter semantic variants so gauges and badges keep
  /// AA contrast; non-finite values are treated as the lowest band.
  static Color scoreColorFor(Brightness brightness, double score) {
    final dark = brightness == Brightness.dark;
    if (!score.isFinite || score < 50) {
      return dark ? errorLight : error;
    }
    if (score < 80) return dark ? darkWarning : warning;
    return dark ? darkSuccess : success;
  }

  /// Low-alpha container tint matching [scoreColorFor], used behind score
  /// badges and pills so the background never drifts from the gauge color.
  static Color scoreContainerFor(Brightness brightness, double score) =>
      scoreColorFor(brightness, score).withValues(alpha: 0.12);

  /// Semantic trend color for up/down deltas (e.g. weekly application counts).
  static Color deltaColorFor(Brightness brightness, {required bool positive}) {
    if (positive) {
      return brightness == Brightness.dark ? darkSuccess : success;
    }
    return brightness == Brightness.dark ? errorLight : error;
  }
}
