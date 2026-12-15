import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';

void main() {
  test('scoreColorFor maps bands to semantic colors per brightness', () {
    expect(AppColors.scoreColorFor(Brightness.light, 90), AppColors.success);
    expect(AppColors.scoreColorFor(Brightness.light, 65), AppColors.warning);
    expect(AppColors.scoreColorFor(Brightness.light, 20), AppColors.error);
    expect(AppColors.scoreColorFor(Brightness.dark, 90), AppColors.darkSuccess);
    expect(AppColors.scoreColorFor(Brightness.dark, 65), AppColors.darkWarning);
    expect(AppColors.scoreColorFor(Brightness.dark, 20), AppColors.errorLight);
  });

  test('non-finite scores fall into the lowest band', () {
    expect(
      AppColors.scoreColorFor(Brightness.light, double.nan),
      AppColors.error,
    );
    expect(
      AppColors.scoreColorFor(Brightness.dark, double.infinity),
      AppColors.errorLight,
    );
  });

  test('deltaColorFor returns green for positive and red for negative', () {
    expect(
      AppColors.deltaColorFor(Brightness.light, positive: true),
      AppColors.success,
    );
    expect(
      AppColors.deltaColorFor(Brightness.dark, positive: false),
      AppColors.errorLight,
    );
  });
}
