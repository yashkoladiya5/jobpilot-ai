import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';

JobApplication _job({
  String? location,
  String? salaryRange,
  DateTime? appliedDate,
  bool favorite = false,
  String? notes,
}) =>
    JobApplication(
      id: 'job-1',
      companyName: 'Acme',
      role: 'Engineer',
      location: location,
      salaryRange: salaryRange,
      appliedDate: appliedDate ?? DateTime.now(),
      status: ApplicationStatus.applied,
      isFavorite: favorite,
      notes: notes,
    );

void main() {
  group('salaryFloorInThousands', () {
    test('parses k-suffixed ranges and uses the lower bound', () {
      expect(salaryFloorInThousands('\$120k - \$150k'), 120);
    });

    test('parses full numbers', () {
      expect(salaryFloorInThousands('90,000 - 110,000 USD'), 90);
    });

    test('treats comma decimals as fractions of a thousand', () {
      expect(salaryFloorInThousands('1,5k - 2,5k'), 1.5);
    });

    test('returns null for missing or unparseable values', () {
      expect(salaryFloorInThousands(null), isNull);
      expect(salaryFloorInThousands('Competitive'), isNull);
      expect(salaryFloorInThousands('3 days a week'), isNull);
    });

    test('ignores bare numbers that are not annual salary figures', () {
      expect(salaryFloorInThousands('Level 3 role, \$120k'), 120);
      expect(salaryFloorInThousands('Level 3 role, 90,000 - 110,000'), 90);
    });
  });

  group('jobMatchesNonStatusFilters', () {
    test('applies salary floors', () {
      const filters = JobFilterOptions(minSalary: 100);
      expect(
        jobMatchesNonStatusFilters(_job(salaryRange: '\$110k'), filters),
        isTrue,
      );
      expect(
        jobMatchesNonStatusFilters(_job(salaryRange: '\$80k'), filters),
        isFalse,
      );
      expect(
        jobMatchesNonStatusFilters(_job(), filters),
        isFalse,
      );
    });

    test('applies location and favorites', () {
      const filters = JobFilterOptions(locationType: 'remote', favoritesOnly: true);
      expect(
        jobMatchesNonStatusFilters(
          _job(location: 'Remote - US', favorite: true),
          filters,
        ),
        isTrue,
      );
      expect(
        jobMatchesNonStatusFilters(
          _job(location: 'Remote - US'),
          filters,
        ),
        isFalse,
      );
    });

    test('applies date ranges', () {
      const filters = JobFilterOptions(dateRange: '7d');
      expect(
        jobMatchesNonStatusFilters(
          _job(appliedDate: DateTime.now().subtract(const Duration(days: 2))),
          filters,
        ),
        isTrue,
      );
      expect(
        jobMatchesNonStatusFilters(
          _job(appliedDate: DateTime.now().subtract(const Duration(days: 30))),
          filters,
        ),
        isFalse,
      );
    });
  });
}
