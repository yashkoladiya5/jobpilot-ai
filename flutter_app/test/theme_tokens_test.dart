import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/core/theme/app_theme.dart';

void main() {
  test('radius scale is strictly increasing', () {
    expect(AppTheme.radiusSmall, lessThan(AppTheme.radiusMedium));
    expect(AppTheme.radiusMedium, lessThan(AppTheme.radiusLarge));
  });

  test('touch target meets the 48dp accessibility minimum', () {
    expect(AppTheme.minTouchTarget, greaterThanOrEqualTo(48));
  });

  test('brightness helpers pick matching surface tokens', () {
    expect(AppColors.backgroundFor(Brightness.light), AppColors.background);
    expect(AppColors.backgroundFor(Brightness.dark), AppColors.darkBackground);
    expect(AppColors.surfaceFor(Brightness.dark), AppColors.darkSurface);
    expect(AppColors.textPrimaryFor(Brightness.dark), AppColors.darkTextPrimary);
  });

  test('score containers reuse the semantic score color', () {
    final container = AppColors.scoreContainerFor(Brightness.light, 90);
    expect(container, AppColors.success.withValues(alpha: 0.12));
  });
}
