int _asInt(Object? value, {int fallback = 0}) {
  // Counts cannot be negative; upstream inconsistencies fall back instead of
  // rendering negative volumes or inflating aggregate pipeline totals.
  if (value is int) return value >= 0 ? value : fallback;
  if (value is num && value.isFinite) {
    return value >= 0 ? value.toInt() : fallback;
  }
  if (value is String) {
    final trimmed = value.trim();
    final parsed = int.tryParse(trimmed);
    if (parsed != null) return parsed >= 0 ? parsed : fallback;
    final asDouble = double.tryParse(trimmed);
    if (asDouble != null && asDouble.isFinite) {
      return asDouble >= 0 ? asDouble.toInt() : fallback;
    }
  }
  return fallback;
}

double _asDouble(Object? value, {double fallback = 0}) {
  if (value is num && value.isFinite) return value.toDouble();
  if (value is String) {
    final parsed = double.tryParse(value.trim());
    if (parsed != null && parsed.isFinite) return parsed;
  }
  return fallback;
}

Map<String, dynamic> _stringKeyedMap(Object? raw) {
  if (raw is! Map) return const <String, dynamic>{};
  final result = <String, dynamic>{};
  raw.forEach((key, value) {
    if (key is String) result[key] = value;
  });
  return result;
}

class PipelineAnalytics {
  final int totalApplications;
  final List<StatusCount> byStatus;
  final ConversionRates conversionRates;
  final double averageDaysInPipeline;
  final List<CompanyCount> topCompanies;
  final List<MonthlyTrend> monthlyTrend;

  const PipelineAnalytics({
    required this.totalApplications,
    required this.byStatus,
    required this.conversionRates,
    required this.averageDaysInPipeline,
    required this.topCompanies,
    required this.monthlyTrend,
  });

  factory PipelineAnalytics.fromJson(Map<String, dynamic> json) =>
      PipelineAnalytics(
        totalApplications: _asInt(json['totalApplications']),
        byStatus: _mapList(json['byStatus'], StatusCount.fromJson),
        conversionRates: ConversionRates.fromJson(
          _stringKeyedMap(json['conversionRates']),
        ),
        averageDaysInPipeline: _asDouble(json['averageDaysInPipeline']),
        topCompanies: _mapList(json['topCompanies'], CompanyCount.fromJson),
        monthlyTrend: _mapList(json['monthlyTrend'], MonthlyTrend.fromJson),
      );

  /// Maps a loosely-typed JSON array through [fromJson], skipping entries
  /// that are not objects so one malformed row cannot fail the whole payload.
  static List<T> _mapList<T>(
    Object? raw,
    T Function(Map<String, dynamic>) fromJson,
  ) {
    if (raw is! List) return const [];
    return raw
        .whereType<Map>()
        .map((e) => fromJson(_stringKeyedMap(e)))
        .toList(growable: false);
  }

  /// Count for one backend status key, 0 when absent.
  int countFor(String status) => byStatus
      .where((s) => s.status.toUpperCase() == status.toUpperCase())
      .fold(0, (sum, s) => sum + s.count);

  /// Most active month by application volume, or null when no trend data.
  MonthlyTrend? get busiestMonth {
    if (monthlyTrend.isEmpty) return null;
    return monthlyTrend.reduce(
      (a, b) => a.applications >= b.applications ? a : b,
    );
  }

  int get interviewCount => countFor('INTERVIEW');
  int get offerCount => countFor('OFFER');

  /// True when the pipeline has at least one tracked application.
  bool get hasData => totalApplications > 0;

  /// Human-readable average time in pipeline, e.g. "12.4 days". Non-finite
  /// values fall back to 0.0 so labels never render NaN.
  String get averageDaysLabel {
    final days = averageDaysInPipeline.isFinite ? averageDaysInPipeline : 0.0;
    return '${days.toStringAsFixed(1)} days';
  }

  /// Overall success rate formatted as a percentage string. Non-finite values
  /// fall back to 0.0 so labels never render NaN.
  String get successRateLabel {
    final rate = conversionRates.overallSuccessRate;
    final safe = rate.isFinite ? rate : 0.0;
    return '${safe.toStringAsFixed(1)}%';
  }

  /// Applications still moving through the pipeline (saved/applied/
  /// interview), excluding terminal stages.
  int get activeCount =>
      countFor('SAVED') + countFor('APPLIED') + interviewCount;

  /// Statuses with a non-zero count, largest first, for chart legends.
  List<StatusCount> get nonEmptyStatuses {
    final entries = byStatus.where((s) => s.count > 0).toList();
    entries.sort((a, b) => b.count.compareTo(a.count));
    return entries;
  }

  /// Most recent month in the trend series, or null when unavailable.
  MonthlyTrend? get latestMonth {
    if (monthlyTrend.isEmpty) return null;
    return monthlyTrend.reduce(
      (a, b) => a.month.compareTo(b.month) >= 0 ? a : b,
    );
  }

  /// Company with the most applications, or null when none reported.
  CompanyCount? get topCompany {
    if (topCompanies.isEmpty) return null;
    return topCompanies.reduce((a, b) => a.count >= b.count ? a : b);
  }
}

class StatusCount {
  final String status;
  final int count;
  final double percentage;

  StatusCount({
    required this.status,
    required this.count,
    required this.percentage,
  });

  @override
  bool operator ==(Object other) {
    if (identical(this, other)) return true;
    return other is StatusCount &&
        other.status == status &&
        other.count == count &&
        other.percentage == percentage;
  }

  @override
  int get hashCode => Object.hash(status, count, percentage);

  factory StatusCount.fromJson(Map<String, dynamic> json) => StatusCount(
        status: json['status'] is String ? json['status'] as String : '',
        count: _asInt(json['count']),
        percentage: _asDouble(json['percentage']),
      );
}

class ConversionRates {
  final double appliedToInterview;
  final double interviewToOffer;
  final double overallSuccessRate;

  ConversionRates({
    required this.appliedToInterview,
    required this.interviewToOffer,
    required this.overallSuccessRate,
  });

  factory ConversionRates.fromJson(Map<String, dynamic> json) =>
      ConversionRates(
        appliedToInterview: _asDouble(json['appliedToInterview']),
        interviewToOffer: _asDouble(json['interviewToOffer']),
        overallSuccessRate: _asDouble(json['overallSuccessRate']),
      );
}

class CompanyCount {
  final String company;
  final int count;

  CompanyCount({required this.company, required this.count});

  factory CompanyCount.fromJson(Map<String, dynamic> json) => CompanyCount(
        company: json['company'] is String ? json['company'] as String : '',
        count: _asInt(json['count']),
      );
}

class MonthlyTrend {
  final String month;
  final int applications;
  final int interviews;
  final int offers;

  MonthlyTrend({
    required this.month,
    required this.applications,
    required this.interviews,
    required this.offers,
  });

  factory MonthlyTrend.fromJson(Map<String, dynamic> json) => MonthlyTrend(
        month: json['month'] is String ? json['month'] as String : '',
        applications: _asInt(json['applications']),
        interviews: _asInt(json['interviews']),
        offers: _asInt(json['offers']),
      );
}

class TimelineEntry {
  final String week;
  final int count;
  final Map<String, int> statuses;

  TimelineEntry({
    required this.week,
    required this.count,
    required this.statuses,
  });

  factory TimelineEntry.fromJson(Map<String, dynamic> json) => TimelineEntry(
        week: json['week'] is String ? json['week'] as String : '',
        count: _asInt(json['count']),
        statuses: json['statuses'] is Map
            ? (json['statuses'] as Map).map(
                (key, value) => MapEntry(key.toString(), _asInt(value)),
              )
            : <String, int>{},
      );
}
