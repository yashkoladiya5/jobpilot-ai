import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';

void main() {
  test('filter options compare by value including status sets', () {
    const a = JobFilterOptions(
      statuses: {ApplicationStatus.applied, ApplicationStatus.interview},
      locationType: 'remote',
      minSalary: 100,
    );
    const b = JobFilterOptions(
      statuses: {ApplicationStatus.interview, ApplicationStatus.applied},
      locationType: 'remote',
      minSalary: 100,
    );
    expect(a, b);
    expect(a.hashCode, b.hashCode);
  });

  test('changing a filter breaks equality', () {
    const base = JobFilterOptions();
    expect(base, isNot(const JobFilterOptions(locationType: 'hybrid')));
    expect(base, isNot(const JobFilterOptions(favoritesOnly: true)));
  });
}
