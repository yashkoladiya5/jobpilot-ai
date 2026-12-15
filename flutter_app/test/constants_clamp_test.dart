import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';

void main() {
  test('page size clamps into the supported range', () {
    expect(AppConstants.clampPageSize(0), 1);
    expect(AppConstants.clampPageSize(20), 20);
    expect(AppConstants.clampPageSize(500), AppConstants.maxPageSize);
  });

  test('page numbers never drop below one', () {
    expect(AppConstants.clampPage(-3), 1);
    expect(AppConstants.clampPage(0), 1);
    expect(AppConstants.clampPage(4), 4);
  });

  test('megabytesFor rounds up partial megabytes', () {
    expect(AppConstants.megabytesFor(0), 0);
    expect(AppConstants.megabytesFor(-10), 0);
    expect(AppConstants.megabytesFor(1), 1);
    expect(AppConstants.megabytesFor(1024 * 1024 + 1), 2);
  });
}
