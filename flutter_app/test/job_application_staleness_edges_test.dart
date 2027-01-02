import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';

JobApplication _job({
  required DateTime appliedDate,
  DateTime? updatedAt,
  ApplicationStatus status = ApplicationStatus.applied,
}) =>
    JobApplication(
      id: 'j1',
      companyName: 'Acme',
      role: 'Engineer',
      status: status,
      appliedDate: appliedDate,
      updatedAt: updatedAt,
    );

void main() {
  group('JobApplication.isStale boundaries', () {
    test('negative thresholds never mark an application stale', () {
      final veryOld = _job(appliedDate: DateTime.now().subtract(const Duration(days: 400)));

      expect(veryOld.isStale(days: -1), isFalse);
      expect(veryOld.isStale(days: -100), isFalse);
      expect(veryOld.isStale(), isTrue);
    });

    test('closed applications are never stale', () {
      for (final status in [
        ApplicationStatus.rejected,
        ApplicationStatus.withdrawn,
      ]) {
        final old = _job(
          appliedDate: DateTime.now().subtract(const Duration(days: 100)),
          status: status,
        );
        expect(old.isStale(), isFalse, reason: status.name);
      }
    });

    test('zero threshold flags applications touched before today', () {
      final now = DateTime.now();
      final touchedEarlier = _job(
        appliedDate: now.subtract(const Duration(days: 2)),
        updatedAt: now.subtract(const Duration(days: 2)),
      );
      final touchedToday = _job(appliedDate: now, updatedAt: now);

      expect(touchedEarlier.isStale(days: 0), isTrue);
      expect(touchedToday.isStale(days: 0), isFalse);
    });

    test('uses updatedAt over appliedDate when both exist', () {
      final now = DateTime.now();
      final staleAppliedFreshUpdate = _job(
        appliedDate: now.subtract(const Duration(days: 60)),
        updatedAt: now.subtract(const Duration(days: 1)),
      );
      expect(staleAppliedFreshUpdate.isStale(), isFalse);

      final freshAppliedStaleUpdate = _job(
        appliedDate: now.subtract(const Duration(days: 2)),
        updatedAt: now.subtract(const Duration(days: 60)),
      );
      expect(freshAppliedStaleUpdate.isStale(), isTrue);
    });
  });
}
