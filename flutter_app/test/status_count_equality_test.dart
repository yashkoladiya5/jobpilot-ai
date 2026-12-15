import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';

void main() {
  test('status counts compare by value', () {
    final a = StatusCount(status: 'APPLIED', count: 3, percentage: 30);
    final b = StatusCount(status: 'APPLIED', count: 3, percentage: 30);
    expect(a, b);
    expect(a.hashCode, b.hashCode);
  });

  test('different counts are not equal', () {
    final a = StatusCount(status: 'APPLIED', count: 3, percentage: 30);
    final b = StatusCount(status: 'APPLIED', count: 4, percentage: 40);
    expect(a, isNot(b));
  });
}
