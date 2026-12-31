import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:jobpilot_ai/core/theme/app_colors.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class JobFilterOptions {
  final Set<ApplicationStatus> statuses;
  final String locationType; // 'all', 'remote', 'hybrid', 'onsite'
  final bool favoritesOnly;
  final bool withNotesOnly;
  final double minSalary;
  final String dateRange; // 'all', '7d', '30d', '90d'

  /// Values accepted by the location and date-range filters. Shared with the
  /// bottom sheet so a stale or unknown value can never crash or mislabel.
  static const Set<String> validLocationTypes = {
    'all',
    'remote',
    'hybrid',
    'onsite',
  };
  static const Set<String> validDateRanges = {'all', '7d', '30d', '90d'};

  const JobFilterOptions({
    this.statuses = const {},
    this.locationType = 'all',
    this.favoritesOnly = false,
    this.withNotesOnly = false,
    this.minSalary = 0,
    this.dateRange = 'all',
  });

  bool get hasActiveFilters =>
      statuses.isNotEmpty ||
      locationType != 'all' ||
      favoritesOnly ||
      withNotesOnly ||
      minSalary > 0 ||
      dateRange != 'all';

  int get activeFilterCount {
    int count = 0;
    if (statuses.isNotEmpty) count += statuses.length;
    if (locationType != 'all') count++;
    if (favoritesOnly) count++;
    if (withNotesOnly) count++;
    if (minSalary > 0) count++;
    if (dateRange != 'all') count++;
    return count;
  }

  /// Filter set with nothing applied, used to reset the sheet.
  static const JobFilterOptions empty = JobFilterOptions();

  /// Toggles a single status while preserving every other filter.
  JobFilterOptions toggleStatus(ApplicationStatus status) {
    final next = Set<ApplicationStatus>.of(statuses);
    if (!next.remove(status)) next.add(status);
    return copyWith(statuses: next);
  }

  /// Instance copy with no filters applied, so callers can call
  /// `filters.clear()` instead of referencing the static [empty] constant.
  JobFilterOptions clear() => empty;

  /// Short, human-readable summary for the active-filter chip, e.g.
  /// "3 filters · Remote · 90d". Falls back to "No filters" when empty.
  String get summaryLabel {
    if (!hasActiveFilters) return 'No filters';
    final parts = <String>[
      if (statuses.isNotEmpty)
        '${statuses.length} ${statuses.length == 1 ? 'status' : 'statuses'}',
      if (validLocationTypes.contains(locationType) && locationType != 'all')
        _capitalized(locationType),
      if (favoritesOnly) 'Favorites',
      if (withNotesOnly) 'With notes',
      if (minSalary > 0) '\$${minSalary.round()}k+',
      if (validDateRanges.contains(dateRange) && dateRange != 'all')
        dateRangeLabel(dateRange),
    ];
    return parts.isEmpty ? 'No filters' : parts.join(' · ');
  }

  /// Human label for a [dateRange] value, shared by the summary and the sheet.
  static String dateRangeLabel(String value) {
    switch (value) {
      case '7d':
        return 'Last 7 days';
      case '30d':
        return 'Last 30 days';
      case '90d':
        return 'Last 90 days';
      default:
        return 'All time';
    }
  }

  static String _capitalized(String value) =>
      value.isEmpty ? value : '${value[0].toUpperCase()}${value.substring(1)}';

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is JobFilterOptions &&
        setEquals(other.statuses, statuses) &&
        other.locationType == locationType &&
        other.favoritesOnly == favoritesOnly &&
        other.withNotesOnly == withNotesOnly &&
        other.minSalary == minSalary &&
        other.dateRange == dateRange;
  }

  @override
  int get hashCode => Object.hash(
        Object.hashAllUnordered(statuses),
        locationType,
        favoritesOnly,
        withNotesOnly,
        minSalary,
        dateRange,
      );

  JobFilterOptions copyWith({
    Set<ApplicationStatus>? statuses,
    String? locationType,
    bool? favoritesOnly,
    bool? withNotesOnly,
    double? minSalary,
    String? dateRange,
  }) {
    return JobFilterOptions(
      statuses: statuses ?? this.statuses,
      locationType: locationType ?? this.locationType,
      favoritesOnly: favoritesOnly ?? this.favoritesOnly,
      withNotesOnly: withNotesOnly ?? this.withNotesOnly,
      minSalary: minSalary ?? this.minSalary,
      dateRange: dateRange ?? this.dateRange,
    );
  }
}

/// Parses the lowest annual figure from a free-text salary range and returns
/// it in thousands (the unit used by the filter slider). Accepts forms like
/// "$120k - $150k", "120,000-150,000", and "£90K". Returns null when no
/// number can be read.
double? _parseSalaryToken(String raw) {
  final token = raw.trim();
  if (token.isEmpty) return null;
  if (!token.contains(',')) return double.tryParse(token);
  final lastComma = token.lastIndexOf(',');
  final lastDot = token.lastIndexOf('.');
  if (token.contains('.')) {
    // Both separators appear: whichever comes last is the decimal mark.
    if (lastComma > lastDot) {
      return double.tryParse(
        token.replaceAll('.', '').replaceAll(',', '.'),
      );
    }
    return double.tryParse(token.replaceAll(',', ''));
  }
  final parts = token.split(',');
  // Three digits after the comma means a thousands separator ("90,000");
  // one or two digits mean a decimal comma ("1,5k").
  if (parts.length == 2 && parts[1].length == 3 && parts[0].isNotEmpty) {
    return double.tryParse(parts.join());
  }
  if (parts.length > 2 && parts.skip(1).every((p) => p.length == 3)) {
    return double.tryParse(parts.join());
  }
  return double.tryParse(token.replaceAll(',', '.'));
}

double? salaryFloorInThousands(String? raw) {
  final text = raw?.trim();
  if (text == null || text.isEmpty) return null;
  final matches = RegExp(r'(\d(?:[\d.,]*\d)?)\s*([kK])?')
      .allMatches(text)
      .map((match) {
        final value = _parseSalaryToken(match.group(1)!);
        if (value == null) return null;
        final isK = match.group(2) != null;
        if (isK) return value;
        // Bare numbers under 1000 are usually counts or dates ("2 days"),
        // not annual salaries; require thousands or a k suffix.
        if (value < 1000) return null;
        return value / 1000;
      })
      .whereType<double>()
      .where((value) => value.isFinite && value > 0)
      .toList();
  if (matches.isEmpty) return null;
  matches.sort();
  return matches.first;
}

/// True when [job] passes the non-status filters (location, date, salary,
/// favorites, notes). Kept separate so the status chip and the advanced
/// status list can compose with it.
bool jobMatchesNonStatusFilters(JobApplication job, JobFilterOptions filters) {
  if (filters.favoritesOnly && !job.isFavorite) return false;
  if (filters.withNotesOnly && !job.hasNotes) return false;

  if (filters.locationType != 'all') {
    final location = (job.location ?? '').toLowerCase();
    switch (filters.locationType) {
      case 'remote':
        if (!location.contains('remote')) return false;
      case 'hybrid':
        if (!location.contains('hybrid')) return false;
      case 'onsite':
        if (location.isEmpty ||
            location.contains('remote') ||
            location.contains('hybrid')) {
          return false;
        }
    }
  }

  if (filters.dateRange != 'all') {
    const dayOptions = {'7d': 7, '30d': 30, '90d': 90};
    final days = dayOptions[filters.dateRange];
    if (days != null) {
      // Compare against the start of the boundary day so "Last 7 Days" means
      // seven calendar days rather than a rolling 168-hour window.
      final now = DateTime.now();
      final today = DateTime(now.year, now.month, now.day);
      final threshold = today.subtract(Duration(days: days));
      if (job.appliedDate.isBefore(threshold)) return false;
    }
  }

  if (filters.minSalary > 0) {
    final floor = salaryFloorInThousands(job.salaryRange);
    if (floor == null || floor < filters.minSalary) return false;
  }

  return true;
}

/// True when [job] passes all currently applied filters.
bool jobMatchesFilters(JobApplication job, JobFilterOptions filters) {
  if (filters.statuses.isNotEmpty && !filters.statuses.contains(job.status)) {
    return false;
  }
  return jobMatchesNonStatusFilters(job, filters);
}

class JobFilterBottomSheet extends StatefulWidget {
  final JobFilterOptions initialFilters;
  final Function(JobFilterOptions) onApply;

  const JobFilterBottomSheet({
    super.key,
    required this.initialFilters,
    required this.onApply,
  });

  @override
  State<JobFilterBottomSheet> createState() => _JobFilterBottomSheetState();
}

class _JobFilterBottomSheetState extends State<JobFilterBottomSheet> {
  static const double _maxSalary = 250;
  static const double _salaryStep = 10;

  static const Map<String, String> _locationOptions = {
    'all': 'All',
    'remote': 'Remote',
    'hybrid': 'Hybrid',
    'onsite': 'Onsite',
  };
  static const Map<String, String> _dateRangeOptions = {
    'all': 'All Time',
    '7d': 'Last 7 Days',
    '30d': 'Last 30 Days',
    '90d': 'Last 90 Days',
  };

  late Set<ApplicationStatus> _statuses;
  late String _locationType;
  late bool _favoritesOnly;
  late bool _withNotesOnly;
  late double _minSalary;
  late String _dateRange;

  @override
  void initState() {
    super.initState();
    final initial = widget.initialFilters;
    _statuses = Set.of(initial.statuses);
    _locationType = _locationOptions.containsKey(initial.locationType)
        ? initial.locationType
        : 'all';
    _favoritesOnly = initial.favoritesOnly;
    _withNotesOnly = initial.withNotesOnly;
    _minSalary = _clampSalary(initial.minSalary);
    _dateRange = _dateRangeOptions.containsKey(initial.dateRange)
        ? initial.dateRange
        : 'all';
  }

  /// Keeps a persisted or externally supplied value inside the slider range
  /// and snapped to a division so the Slider never asserts.
  static double _clampSalary(double value) {
    if (!value.isFinite || value <= 0) return 0;
    final clamped = value.clamp(0.0, _maxSalary).toDouble();
    return (clamped / _salaryStep).round() * _salaryStep;
  }

  int get _activeFilterCount {
    var count = 0;
    if (_statuses.isNotEmpty) count += _statuses.length;
    if (_locationType != 'all') count++;
    if (_favoritesOnly) count++;
    if (_withNotesOnly) count++;
    if (_minSalary > 0) count++;
    if (_dateRange != 'all') count++;
    return count;
  }

  void _reset() {
    setState(() {
      _statuses = <ApplicationStatus>{};
      _locationType = 'all';
      _favoritesOnly = false;
      _withNotesOnly = false;
      _minSalary = 0;
      _dateRange = 'all';
    });
  }

  JobFilterOptions _buildOptions() {
    return JobFilterOptions(
      statuses: _statuses,
      locationType: _locationType,
      favoritesOnly: _favoritesOnly,
      withNotesOnly: _withNotesOnly,
      minSalary: _minSalary,
      dateRange: _dateRange,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final activeCount = _activeFilterCount;

    return AnimatedPadding(
      duration: const Duration(milliseconds: 150),
      curve: Curves.easeOut,
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: Container(
        decoration: BoxDecoration(
          color: theme.scaffoldBackgroundColor,
          borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        ),
        child: SafeArea(
          top: false,
          minimum: const EdgeInsets.only(bottom: 24),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: theme.colorScheme.onSurface.withValues(
                        alpha: 0.25,
                      ),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Semantics(
                      header: true,
                      child: Text(
                        'Filter Applications',
                        style: theme.textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                    TextButton(
                      onPressed: activeCount > 0 ? _reset : null,
                      child: const Text('Reset All'),
                    ),
                  ],
                ),
                const Divider(height: 24),
                _buildSectionHeader('Application Status'),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: ApplicationStatus.values.map((status) {
                    final isSelected = _statuses.contains(status);
                    return FilterChip(
                      label: Text(status.label),
                      selected: isSelected,
                      selectedColor: AppColors.primaryLight.withValues(
                        alpha: 0.2,
                      ),
                      onSelected: (selected) {
                        setState(() {
                          if (selected) {
                            _statuses.add(status);
                          } else {
                            _statuses.remove(status);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 12),
                if (activeCount > 0)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      onPressed: _reset,
                      icon: const Icon(Icons.clear_all, size: 18),
                      label: const Text('Clear all'),
                    ),
                  ),
                const SizedBox(height: 20),
                _buildSectionHeader('Workplace Type'),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final entry in _locationOptions.entries)
                      _buildChoiceChip(
                        entry.value,
                        entry.key,
                        _locationType,
                        (val) => setState(() => _locationType = val),
                      ),
                  ],
                ),
                const SizedBox(height: 20),
                _buildSectionHeader('Applied Date Range'),
                Wrap(
                  spacing: 8,
                  children: [
                    for (final entry in _dateRangeOptions.entries)
                      _buildChoiceChip(
                        entry.value,
                        entry.key,
                        _dateRange,
                        (val) => setState(() => _dateRange = val),
                      ),
                  ],
                ),
                const SizedBox(height: 20),
                _buildSectionHeader('Minimum Target Salary'),
                Text(
                  _minSalary > 0
                      ? '\$${_minSalary.round()}k+/yr'
                      : 'Any salary',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: AppColors.primary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                Semantics(
                  label: 'Minimum target salary',
                  child: Slider(
                    value: _minSalary,
                    max: _maxSalary,
                    divisions: (_maxSalary / _salaryStep).round(),
                    label: _minSalary > 0 ? '\$${_minSalary.round()}k' : 'Any',
                    semanticFormatterCallback: (value) => value > 0
                        ? 'Minimum salary \$${value.round()} thousand per year'
                        : 'Any salary',
                    onChanged: (val) => setState(() => _minSalary = val),
                  ),
                ),
                const SizedBox(height: 12),
                _buildSectionHeader('Preferences'),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Starred / Favorites only'),
                  value: _favoritesOnly,
                  onChanged: (v) => setState(() => _favoritesOnly = v),
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Has personal notes'),
                  value: _withNotesOnly,
                  onChanged: (v) => setState(() => _withNotesOnly = v),
                ),
                const SizedBox(height: 24),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: ElevatedButton(
                    onPressed: () {
                      widget.onApply(_buildOptions());
                      Navigator.pop(context);
                    },
                    child: Semantics(
                      liveRegion: true,
                      child: Text(
                        _applyLabel(activeCount),
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// Builds a correctly pluralized apply label for the active filter count.
  String _applyLabel(int count) {
    if (count == 0) return 'Apply Filters';
    if (count == 1) return 'Apply 1 Filter';
    return 'Apply $count Filters';
  }

  Widget _buildSectionHeader(String title) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        header: true,
        child: Text(
          title,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w700,
            color: theme.colorScheme.onSurface,
          ),
        ),
      ),
    );
  }

  Widget _buildChoiceChip(
    String label,
    String value,
    String groupValue,
    Function(String) onSelected,
  ) {
    final isSelected = groupValue == value;
    return ChoiceChip(
      label: Text(label),
      selected: isSelected,
      selectedColor: AppColors.primaryLight.withValues(alpha: 0.2),
      onSelected: (_) => onSelected(value),
    );
  }
}
