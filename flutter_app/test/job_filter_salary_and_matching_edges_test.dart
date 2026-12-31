import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';

JobApplication _job({
  ApplicationStatus status = ApplicationStatus.applied,
  String? location,
  String? salaryRange,
  String? notes,
  bool isFavorite = false,
  DateTime? appliedDate,
}) =>
    JobApplication(
      id: 'job-1',
      companyName: 'Acme',
      role: 'Engineer',
      status: status,
      location: location,
      salaryRange: salaryRange,
      notes: notes,
      isFavorite: isFavorite,
      appliedDate: appliedDate ?? DateTime.now(),
    );

void main() {
  group('salaryFloorInThousands edge formats', () {
    test('parses grouped thousands with decimals', () {
      expect(
        salaryFloorInThousands('\$120,000.50 - \$150,000'),
        closeTo(120.0005, 1e-9),
      );
      expect(
        salaryFloorInThousands('\$1,234.5k - \$1,500k'),
        closeTo(1234.5, 1e-9),
      );
    });

    test('supports decimal commas and European grouping', () {
      expect(salaryFloorInThousands('1,5k'), 1.5);
      expect(
        salaryFloorInThousands('1.234,56k'),
        closeTo(1234.56, 1e-9),
      );
      expect(salaryFloorInThousands('1,234,567'), closeTo(1234.567, 1e-9));
    });

    test('drops bare counts, zero values, and malformed separators', () {
      expect(salaryFloorInThousands('2 days'), isNull);
      expect(salaryFloorInThousands('\$0'), isNull);
      expect(salaryFloorInThousands('1,23,456'), isNull);
      expect(salaryFloorInThousands('   '), isNull);
      expect(salaryFloorInThousands(null), isNull);
    });
  });

  group('jobMatchesNonStatusFilters edge cases', () {
    test('date range compares against calendar-day boundaries', () {
      final recent = _job(
        appliedDate: DateTime.now().subtract(const Duration(days: 6)),
      );
      final stale = _job(
        appliedDate: DateTime.now().subtract(const Duration(days: 8)),
      );

      const lastSeven = JobFilterOptions(dateRange: '7d');
      expect(jobMatchesNonStatusFilters(recent, lastSeven), isTrue);
      expect(jobMatchesNonStatusFilters(stale, lastSeven), isFalse);

      const unknownRange = JobFilterOptions(dateRange: 'forever');
      expect(jobMatchesNonStatusFilters(stale, unknownRange), isTrue);
    });

    test('location filters match case-insensitively and reject empty onsite',
        () {
      const remote = JobFilterOptions(locationType: 'remote');
      const hybrid = JobFilterOptions(locationType: 'hybrid');
      const onsite = JobFilterOptions(locationType: 'onsite');

      expect(
        jobMatchesNonStatusFilters(
          _job(location: 'Remote - Europe'),
          remote,
        ),
        isTrue,
      );
      expect(
        jobMatchesNonStatusFilters(
          _job(location: 'Berlin (Hybrid)'),
          hybrid,
        ),
        isTrue,
      );
      expect(
        jobMatchesNonStatusFilters(_job(), onsite),
        isFalse,
      );
      expect(
        jobMatchesNonStatusFilters(_job(location: 'Remote'), onsite),
        isFalse,
      );
      expect(
        jobMatchesNonStatusFilters(_job(location: 'Hybrid'), onsite),
        isFalse,
      );
      expect(
        jobMatchesNonStatusFilters(_job(location: 'Berlin, DE'), onsite),
        isTrue,
      );
    });

    test('salary floor must exist and clear the requested minimum', () {
      const wantsHundred = JobFilterOptions(minSalary: 100);

      expect(
        jobMatchesNonStatusFilters(_job(), wantsHundred),
        isFalse,
      );
      expect(
        jobMatchesNonStatusFilters(
          _job(salaryRange: '\$90k - \$150k'),
          wantsHundred,
        ),
        isFalse,
      );
      expect(
        jobMatchesNonStatusFilters(
          _job(salaryRange: '\$110,000 - \$150,000'),
          wantsHundred,
        ),
        isTrue,
      );
    });

    test('combines status, favorites, notes, and location filters', () {
      const filters = JobFilterOptions(
        statuses: {ApplicationStatus.interview},
        locationType: 'remote',
        favoritesOnly: true,
        withNotesOnly: true,
      );

      final matching = _job(
        status: ApplicationStatus.interview,
        location: 'Remote',
        notes: 'Follow up Friday',
        isFavorite: true,
      );
      expect(jobMatchesFilters(matching, filters), isTrue);

      expect(
        jobMatchesFilters(
          matching.copyWith(status: ApplicationStatus.applied),
          filters,
        ),
        isFalse,
      );
      expect(
        jobMatchesFilters(matching.copyWith(isFavorite: false), filters),
        isFalse,
      );
      expect(
        jobMatchesFilters(matching.copyWith(notes: '   '), filters),
        isFalse,
      );
    });
  });
}
