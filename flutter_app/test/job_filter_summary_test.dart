import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';

void main() {
  test('summaryLabel describes active filters', () {
    const filters = JobFilterOptions(
      statuses: {ApplicationStatus.applied, ApplicationStatus.interview},
      locationType: 'remote',
      favoritesOnly: true,
      minSalary: 120,
      dateRange: '30d',
    );
    expect(filters.summaryLabel, contains('2 statuses'));
    expect(filters.summaryLabel, contains('Remote'));
    expect(filters.summaryLabel, contains('Favorites'));
    expect(filters.summaryLabel, contains('\$120k+'));
    expect(filters.summaryLabel, contains('Last 30 days'));
  });

  test('empty filters report no active filters', () {
    expect(JobFilterOptions.empty.hasActiveFilters, isFalse);
    expect(JobFilterOptions.empty.summaryLabel, 'No filters');
    expect(JobFilterOptions.empty.activeFilterCount, 0);
  });

  test('toggleStatus adds then removes a status', () {
    final added = JobFilterOptions.empty.toggleStatus(ApplicationStatus.saved);
    expect(added.statuses, contains(ApplicationStatus.saved));
    final removed = added.toggleStatus(ApplicationStatus.saved);
    expect(removed.statuses, isEmpty);
  });

  test('salaryFloorInThousands parses common formats', () {
    expect(salaryFloorInThousands('\$120k - \$150k'), 120);
    expect(salaryFloorInThousands('120,000-150,000'), 120);
    expect(salaryFloorInThousands('£90K'), 90);
    expect(salaryFloorInThousands('n/a'), isNull);
  });
}
