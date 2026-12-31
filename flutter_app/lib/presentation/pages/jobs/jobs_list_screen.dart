import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/utils/debouncer.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_event.dart';
import 'package:jobpilot_ai/presentation/bloc/job/job_state.dart';
import 'package:jobpilot_ai/presentation/pages/jobs/jobs_kanban_view.dart';
import 'package:jobpilot_ai/presentation/widgets/empty_state.dart';
import 'package:jobpilot_ai/presentation/widgets/error_display.dart';
import 'package:jobpilot_ai/presentation/widgets/job_filter_bottom_sheet.dart';
import 'package:jobpilot_ai/presentation/widgets/shimmer_placeholder.dart';
import 'package:jobpilot_ai/presentation/widgets/status_chip.dart';

class JobsListScreen extends StatefulWidget {
  const JobsListScreen({super.key});

  @override
  State<JobsListScreen> createState() => _JobsListScreenState();
}

class _JobsListScreenState extends State<JobsListScreen> {
  final _searchController = TextEditingController();
  ApplicationStatus? _statusFilter;
  JobFilterOptions _advancedFilters = const JobFilterOptions();
  String _sortBy = 'appliedDate';
  String _sortOrder = 'desc';
  bool _isKanbanMode = false;
  List<JobApplication>? _lastLoadedJobs;
  String _appliedQuery = '';
  late final Debouncer _searchDebouncer;

  @override
  void initState() {
    super.initState();
    _searchDebouncer = Debouncer(delay: AppRetryConstants.searchDebounce);
    context.read<JobBloc>().add(const LoadJobs());
  }

  @override
  void dispose() {
    _searchDebouncer.dispose();
    _searchController.dispose();
    super.dispose();
  }

  /// Applies the search term only after the user pauses, so typing does not
  /// re-filter and re-sort the whole list on every keystroke.
  void _onSearchChanged(String value) {
    final query = value.trim();
    if (query == _appliedQuery) {
      // A pending debounce from a different query must not fire after the
      // user has already typed their way back to the applied search term.
      _searchDebouncer.cancel();
      return;
    }
    if (query.isEmpty) {
      _searchDebouncer.cancel();
      setState(() => _appliedQuery = '');
      return;
    }
    _searchDebouncer(() {
      if (!mounted || query == _appliedQuery) return;
      setState(() => _appliedQuery = query);
    });
  }

  void _submitSearch() {
    final query = _searchController.text.trim();
    _searchDebouncer.cancel();
    FocusScope.of(context).unfocus();
    if (query != _appliedQuery) setState(() => _appliedQuery = query);
  }

  void _clearSearch() {
    _searchDebouncer.cancel();
    if (_searchController.text.isEmpty && _appliedQuery.isEmpty) return;
    _searchController.clear();
    setState(() => _appliedQuery = '');
  }

  void _clearFilters() {
    _searchDebouncer.cancel();
    setState(() {
      _searchController.clear();
      _appliedQuery = '';
      _statusFilter = null;
      _advancedFilters = const JobFilterOptions();
    });
  }

  /// Requests one reload and resolves when the fetch finishes, so the refresh
  /// spinner lasts exactly one cycle and never queues duplicate loads.
  Future<void> _refresh() async {
    final bloc = context.read<JobBloc>();
    final nextState = bloc.stream.firstWhere(
      (s) => s is JobsLoaded || s is JobError,
    );
    if (bloc.state is! JobLoading) {
      bloc.add(const LoadJobs());
    }
    await nextState.timeout(
      const Duration(seconds: 20),
      onTimeout: () => bloc.state,
    );
  }

  /// True when any chip, search term, or advanced filter is narrowing the
  /// list, so the UI can offer a single reset affordance.
  bool get _hasAnyFilter =>
      _searchController.text.trim().isNotEmpty ||
      _statusFilter != null ||
      _advancedFilters.hasActiveFilters;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Job Applications'),
        actions: [
          IconButton(
            icon: Icon(
              _isKanbanMode ? Icons.view_list : Icons.view_kanban_outlined,
            ),
            tooltip: _isKanbanMode ? 'List View' : 'Kanban Board',
            onPressed: () => setState(() => _isKanbanMode = !_isKanbanMode),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        onPressed: () => context.push(AppConstants.jobCreateRoute),
        tooltip: 'Add job application',
        child: const Icon(Icons.add),
      ),
      body: BlocConsumer<JobBloc, JobState>(
        listener: (context, state) {
          final routeIsCurrent = ModalRoute.of(context)?.isCurrent ?? false;
          if (state is JobError &&
              routeIsCurrent &&
              (_lastLoadedJobs?.isNotEmpty ?? false)) {
            ScaffoldMessenger.of(context)
              ..hideCurrentSnackBar()
              ..showSnackBar(
                SnackBar(
                  content: Text(state.message),
                  behavior: SnackBarBehavior.floating,
                ),
              );
          }
        },
        builder: (context, state) {
          return RefreshIndicator(
            onRefresh: _refresh,
            child: _buildStateContent(state),
          );
        },
      ),
    );
  }

  Widget _buildStateContent(JobState state) {
    switch (state) {
      case JobInitial():
        return const _JobsShimmer();
      case JobLoading():
      case JobOperationSuccess():
      case JobDetailLoaded():
      case AnalyticsLoaded():
      case SearchResultsLoaded():
        return _lastLoadedJobs != null && _lastLoadedJobs!.isNotEmpty
            ? _buildJobsList(context, _lastLoadedJobs!)
            : const _JobsShimmer();
      case JobsLoaded(:final jobs):
        _lastLoadedJobs = jobs;
        return _buildJobsList(context, jobs);
      case JobError(:final message):
        if (_lastLoadedJobs?.isNotEmpty ?? false) {
          return _buildJobsList(context, _lastLoadedJobs!);
        }
        return LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              child: ErrorDisplay(
                icon: Icons.cloud_off_outlined,
                title: 'Could not load applications',
                message: message,
                onRetry: () => context.read<JobBloc>().add(const LoadJobs()),
              ),
            ),
          ),
        );
    }
  }

  Widget _buildSearchAndFilterBar() {
    final activeFiltersCount = _advancedFilters.activeFilterCount;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
          child: Row(
            children: [
              Expanded(
                child: Semantics(
                  label: 'Search job applications',
                  child: ValueListenableBuilder<TextEditingValue>(
                    valueListenable: _searchController,
                    builder: (context, value, _) {
                      return TextField(
                        controller: _searchController,
                        textInputAction: TextInputAction.search,
                        onSubmitted: (_) => _submitSearch(),
                        onTapOutside: (_) =>
                            FocusManager.instance.primaryFocus?.unfocus(),
                        decoration: InputDecoration(
                          hintText: 'Search company, role, location...',
                          prefixIcon: const Icon(Icons.search),
                          suffixIcon: value.text.isEmpty
                              ? null
                              : IconButton(
                                  icon: const Icon(Icons.clear),
                                  tooltip: 'Clear search',
                                  onPressed: _clearSearch,
                                ),
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          contentPadding: EdgeInsets.zero,
                          filled: true,
                          fillColor: Theme.of(context).colorScheme.surface,
                        ),
                        maxLength: AppConstants.maxSearchQueryLength,
                        buildCounter:
                            (
                              context, {
                              required currentLength,
                              required isFocused,
                              maxLength,
                            }) => null,
                        onChanged: _onSearchChanged,
                      );
                    },
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Badge(
                isLabelVisible: activeFiltersCount > 0,
                label: ExcludeSemantics(
                  child: Text(
                    activeFiltersCount > 9 ? '9+' : '$activeFiltersCount',
                  ),
                ),
                child: IconButton.filledTonal(
                  icon: const Icon(Icons.tune),
                  tooltip: activeFiltersCount > 0
                      ? 'Filter options, $activeFiltersCount active'
                      : 'Filter options',
                  onPressed: () {
                    showModalBottomSheet(
                      context: context,
                      isScrollControlled: true,
                      useSafeArea: true,
                      shape: const RoundedRectangleBorder(
                        borderRadius: BorderRadius.vertical(
                          top: Radius.circular(24),
                        ),
                      ),
                      builder: (context) => JobFilterBottomSheet(
                        initialFilters: _advancedFilters,
                        onApply: (updated) {
                          if (!mounted) return;
                          setState(() => _advancedFilters = updated);
                        },
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
        SizedBox(
          height: 44,
          child: ListView(
            scrollDirection: Axis.horizontal,
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            children: [
              _buildFilterChip('All', null),
              ...ApplicationStatus.values.map(
                (s) => _buildFilterChip(_statusLabel(s), s),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: Row(
            children: [
              const Text('Sort by: ', style: TextStyle(fontSize: 13)),
              Semantics(
                label: 'Sort applications by',
                child: DropdownButton<String>(
                  value: _sortBy,
                  underline: const SizedBox(),
                  items: const [
                    DropdownMenuItem(
                      value: 'appliedDate',
                      child: Text('Date Applied'),
                    ),
                    DropdownMenuItem(
                      value: 'companyName',
                      child: Text('Company'),
                    ),
                    DropdownMenuItem(value: 'status', child: Text('Status')),
                  ],
                  onChanged: (v) {
                    if (v != null) setState(() => _sortBy = v);
                  },
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                icon: Icon(
                  _sortOrder == 'desc'
                      ? Icons.arrow_downward
                      : Icons.arrow_upward,
                  size: 18,
                ),
                tooltip: _sortOrder == 'desc'
                    ? 'Sorted descending — tap for ascending'
                    : 'Sorted ascending — tap for descending',
                onPressed: () => setState(
                  () => _sortOrder = _sortOrder == 'desc' ? 'asc' : 'desc',
                ),
                constraints: const BoxConstraints(),
                padding: const EdgeInsets.all(4),
              ),
              const Spacer(),
              if (_hasAnyFilter)
                TextButton.icon(
                  onPressed: _clearFilters,
                  icon: const Icon(Icons.filter_alt_off_outlined, size: 16),
                  label: const Text('Reset'),
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildFilterChip(String label, ApplicationStatus? status) {
    final selected = _statusFilter == status;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: FilterChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => setState(() => _statusFilter = status),
      ),
    );
  }

  List<JobApplication> _filterAndSort(List<JobApplication> jobs) {
    var result = jobs.toList();

    // 1. Status Filter from Chip or Advanced Filter
    if (_statusFilter != null) {
      result = result.where((j) => j.status == _statusFilter).toList();
    } else if (_advancedFilters.statuses.isNotEmpty) {
      result = result
          .where((j) => _advancedFilters.statuses.contains(j.status))
          .toList();
    }

    // 2. Search Query (Company, Role, Location, Notes)
    final query = _appliedQuery.toLowerCase();
    if (query.isNotEmpty) {
      result = result
          .where(
            (j) =>
                j.companyName.toLowerCase().contains(query) ||
                j.role.toLowerCase().contains(query) ||
                (j.location != null &&
                    j.location!.toLowerCase().contains(query)) ||
                (j.notes != null && j.notes!.toLowerCase().contains(query)),
          )
          .toList();
    }

    // 3. Location, salary, date, favorites and notes filters live in the
    // filter model so the bottom sheet preview and the list always agree.
    if (_advancedFilters.hasActiveFilters) {
      result = result
          .where((j) => jobMatchesNonStatusFilters(j, _advancedFilters))
          .toList();
    }

    // Sort Result
    result.sort((a, b) {
      int cmp;
      switch (_sortBy) {
        case 'companyName':
          cmp = a.companyName.compareTo(b.companyName);
          break;
        case 'status':
          cmp = a.status.index.compareTo(b.status.index);
          break;
        default:
          cmp = a.appliedDate.compareTo(b.appliedDate);
      }
      return _sortOrder == 'desc' ? -cmp : cmp;
    });
    return result;
  }

  Widget _buildJobsList(BuildContext context, List<JobApplication> jobs) {
    final filtered = _filterAndSort(jobs);
    final theme = Theme.of(context);

    if (_isKanbanMode) {
      return Column(
        children: [
          _buildSearchAndFilterBar(),
          Expanded(child: JobsKanbanView(jobs: filtered)),
        ],
      );
    }

    if (filtered.isEmpty) {
      final hasActiveSearch = _appliedQuery.isNotEmpty;
      final hasActiveFilters =
          _statusFilter != null || _advancedFilters.hasActiveFilters;
      final emptyState = hasActiveSearch || hasActiveFilters
          ? EmptyState(
              icon: Icons.search_off,
              message: hasActiveSearch
                  ? 'No applications match your search'
                  : 'No applications match these filters',
              subtitle: hasActiveSearch
                  ? 'Check the spelling or try a broader company, role, or location.'
                  : 'Remove a filter or reset to see your full pipeline.',
              actionLabel: hasActiveSearch && hasActiveFilters
                  ? 'Clear search & filters'
                  : 'Reset filters',
              actionIcon: Icons.filter_alt_off_outlined,
              onAction: _clearFilters,
            )
          : EmptyState(
              icon: Icons.work_outline,
              message: 'No job applications yet',
              subtitle:
                  'Track your first role to see status, notes, and follow-ups here.',
              actionLabel: 'Add Job',
              actionIcon: Icons.add,
              onAction: () => context.push(AppConstants.jobCreateRoute),
            );

      return CustomScrollView(
        // Allow pull-to-refresh even when the empty state is shorter than
        // the viewport.
        physics: const AlwaysScrollableScrollPhysics(),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        slivers: [
          SliverToBoxAdapter(child: _buildSearchAndFilterBar()),
          SliverFillRemaining(child: emptyState),
        ],
      );
    }

    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      slivers: [
        SliverToBoxAdapter(child: _buildSearchAndFilterBar()),
        SliverToBoxAdapter(child: _buildResultsCount(filtered.length)),
        SliverList(
          delegate: SliverChildBuilderDelegate((context, index) {
            final job = filtered[index];
            return Dismissible(
              key: Key(job.id),
              direction: DismissDirection.endToStart,
              background: Container(
                alignment: Alignment.centerRight,
                padding: const EdgeInsets.only(right: 24),
                color: theme.colorScheme.error,
                child: Icon(Icons.delete, color: theme.colorScheme.onError),
              ),
              confirmDismiss: (direction) async {
                // Swipe-to-delete is destructive; require confirmation.
                if (direction != DismissDirection.endToStart) return false;
                return await showDialog<bool>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: const Text('Delete application?'),
                        content: Text(
                          'Remove ${job.companyName} — ${job.role} from your pipeline?',
                        ),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.of(ctx).pop(false),
                            child: const Text('Cancel'),
                          ),
                          ElevatedButton(
                            onPressed: () => Navigator.of(ctx).pop(true),
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Theme.of(ctx).colorScheme.error,
                              foregroundColor: Theme.of(
                                ctx,
                              ).colorScheme.onError,
                            ),
                            child: const Text('Delete'),
                          ),
                        ],
                      ),
                    ) ??
                    false;
              },
              onDismissed: (_) {
                context.read<JobBloc>().add(DeleteJob(job.id));
              },
              child: Card(
                margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: theme.colorScheme.primary.withValues(
                      alpha: 0.12,
                    ),
                    child: Text(
                      job.companyName.isNotEmpty
                          ? job.companyName[0].toUpperCase()
                          : '?',
                      style: TextStyle(
                        color: theme.colorScheme.primary,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                  title: Text(
                    job.companyName,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(job.role),
                      const SizedBox(height: 4),
                      Text(
                        DateFormat('MMM dd, yyyy').format(job.appliedDate),
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurface.withValues(
                            alpha: 0.55,
                          ),
                        ),
                      ),
                    ],
                  ),
                  trailing: StatusChip(status: job.status),
                  onTap: () =>
                      context.push('${AppConstants.jobsRoute}/${job.id}'),
                ),
              ),
            );
          }, childCount: filtered.length),
        ),
      ],
    );
  }

  /// Small "N applications" caption so users can confirm how many rows the
  /// current filters produced without counting by eye.
  Widget _buildResultsCount(int count) {
    final label = count == 1 ? '1 application' : '$count applications';
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 0),
      child: Semantics(
        liveRegion: true,
        child: Text(
          label,
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
            color: Theme.of(
              context,
            ).colorScheme.onSurface.withValues(alpha: 0.5),
            letterSpacing: 0.3,
          ),
        ),
      ),
    );
  }

  String _statusLabel(ApplicationStatus status) => status.label;
}

class _JobsShimmer extends StatelessWidget {
  const _JobsShimmer();
  @override
  Widget build(BuildContext context) {
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.symmetric(vertical: 8),
      children: List.generate(
        6,
        (_) => const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16, vertical: 4),
          child: ShimmerPlaceholder(width: double.infinity, height: 72),
        ),
      ),
    );
  }
}
