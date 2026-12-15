import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/career_insight.dart';

void main() {
  test('history points compare by date, score, and label', () {
    final date = DateTime.utc(2026, 1, 1);
    final a = CareerHistoryPoint(date: date, score: 70, label: 'Jan');
    final b = CareerHistoryPoint(date: date, score: 70, label: 'Jan');
    expect(a, b);
    expect(a.hashCode, b.hashCode);
    expect(a, isNot(CareerHistoryPoint(date: date, score: 71, label: 'Jan')));
  });
}
