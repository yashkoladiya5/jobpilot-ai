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
      if (locationType != 'all')
        '${locationType[0].toUpperCase()}${locationType.substring(1)}',
      if (favoritesOnly) 'Favorites',
      if (withNotesOnly) 'With notes',
      if (minSalary > 0) '\$${minSalary.round()}k+',
      if (dateRange != 'all') dateRange,
    ];
    return parts.join(' · ');
  }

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
double? salaryFloorInThousands(String? raw) {
  final text = raw?.trim();
  if (text == null || text.isEmpty) return null;
  final matches = RegExp(r'(\d+(?:[.,]\d+)?)\s*([kK])?')
      .allMatches(text)
      .map((match) {
        final value = double.tryParse(match.group(1)!.replaceAll(',', ''));
        if (value == null) return null;
        final isK = match.group(2) != null;
        return isK ? value : value / 1000;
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
      final threshold = DateTime.now().subtract(Duration(days: days));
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
  late Set<ApplicationStatus> _statuses;
  late String _locationType;
  late bool _favoritesOnly;
  late bool _withNotesOnly;
  late double _minSalary;
  late String _dateRange;

  @override
  void initState() {
    super.initState();
    _statuses = Set.from(widget.initialFilters.statuses);
    _locationType = widget.initialFilters.locationType;
    _favoritesOnly = widget.initialFilters.favoritesOnly;
    _withNotesOnly = widget.initialFilters.withNotesOnly;
    _minSalary = widget.initialFilters.minSalary;
    _dateRange = widget.initialFilters.dateRange;
  }

  void _reset() {
    setState(() {
      _statuses.clear();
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

  bool _hasActiveFilters() => _buildOptions().hasActiveFilters;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Container(
      decoration: BoxDecoration(
        color: theme.scaffoldBackgroundColor,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      ),
      padding: EdgeInsets.only(
        top: 16,
        left: 20,
        right: 20,
        bottom: MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      child: SafeArea(
        top: false,
        child: SingleChildScrollView(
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
                    color: theme.colorScheme.onSurface.withValues(alpha: 0.25),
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
                    onPressed: _hasActiveFilters() ? _reset : null,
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
              if (_hasActiveFilters())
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
                  for (final entry in const {
                    'all': 'All',
                    'remote': 'Remote',
                    'hybrid': 'Hybrid',
                    'onsite': 'Onsite',
                  }.entries)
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
                  _buildChoiceChip(
                    'All Time',
                    'all',
                    _dateRange,
                    (val) => setState(() => _dateRange = val),
                  ),
                  _buildChoiceChip(
                    'Last 7 Days',
                    '7d',
                    _dateRange,
                    (val) => setState(() => _dateRange = val),
                  ),
                  _buildChoiceChip(
                    'Last 30 Days',
                    '30d',
                    _dateRange,
                    (val) => setState(() => _dateRange = val),
                  ),
                  _buildChoiceChip(
                    'Last 90 Days',
                    '90d',
                    _dateRange,
                    (val) => setState(() => _dateRange = val),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              _buildSectionHeader('Minimum Target Salary'),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    _minSalary > 0
                        ? '\$${_minSalary.toInt()}k+/yr'
                        : 'Any salary',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: AppColors.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
              Slider(
                value: _minSalary,
                max: 250,
                divisions: 25,
                label: _minSalary > 0 ? '\$${_minSalary.toInt()}k' : 'Any',
                semanticFormatterCallback: (value) => value > 0
                    ? 'Minimum salary \$${value.toInt()} thousand per year'
                    : 'Any salary',
                onChanged: (val) => setState(() => _minSalary = val),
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
                  child: Text(
                    _applyLabel(),
                    style: const TextStyle(fontWeight: FontWeight.bold),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// Builds a correctly pluralized apply label for the active filter count.
  String _applyLabel() {
    final count = _buildOptions().activeFilterCount;
    if (count == 0) return 'Apply Filters';
    if (count == 1) return 'Apply 1 Filter';
    return 'Apply $count Filters';
  }

  Widget _buildSectionHeader(String title) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Text(
        title,
        style: theme.textTheme.titleSmall?.copyWith(
          fontWeight: FontWeight.w700,
          color: theme.colorScheme.onSurface,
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
