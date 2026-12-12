import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/validators.dart';

void main() {
  group('Validators.scoreBand', () {
    test('maps scores into the expected bands', () {
      expect(Validators.scoreBand(95), 'excellent');
      expect(Validators.scoreBand(80), 'excellent');
      expect(Validators.scoreBand(79), 'good');
      expect(Validators.scoreBand(60), 'good');
      expect(Validators.scoreBand(45), 'fair');
      expect(Validators.scoreBand(39), 'low');
      expect(Validators.scoreBand(0), 'low');
    });

    test('treats non-finite scores as the low band', () {
      expect(Validators.scoreBand(double.nan), 'low');
      expect(Validators.scoreBand(double.infinity), 'excellent');
    });

    test('exposes a human label per band', () {
      expect(Validators.scoreBandLabel(90), 'Excellent');
      expect(Validators.scoreBandLabel(65), 'Good');
      expect(Validators.scoreBandLabel(45), 'Fair');
      expect(Validators.scoreBandLabel(10), 'Needs work');
    });
  });
}
