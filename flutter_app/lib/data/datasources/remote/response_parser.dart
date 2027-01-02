/// Shared response-shape validation for the remote data sources.
///
/// Dio decodes JSON into `Map<String, dynamic>` in the common case, but some
/// adapters and error paths surface loosely-typed maps, empty strings, or
/// `null`. Normalizing here turns those surprises into a catchable
/// [FormatException] instead of an uncaught `TypeError`.
Map<String, dynamic> asJsonMap(Object? data, {String? endpoint}) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) {
    try {
      return Map<String, dynamic>.from(data);
    } on TypeError {
      // Non-string keys cannot be represented as a JSON object map.
    }
  }
  final suffix = endpoint == null ? '' : ' from $endpoint';
  throw FormatException(
    'Expected a JSON object response$suffix '
    'but received ${data.runtimeType}',
  );
}

/// Treats an empty body (typical for 204 responses) as a successful envelope
/// so DELETE endpoints do not fail on otherwise valid responses.
Map<String, dynamic> asJsonMapOrEmptySuccess(Object? data, {String? endpoint}) {
  if (data == null || (data is String && data.trim().isEmpty)) {
    return const {'success': true};
  }
  return asJsonMap(data, endpoint: endpoint);
}

/// Safely reads a list payload out of an envelope-shaped response, treating a
/// missing or non-list `data` field as an empty list so pagination callers
/// never have to null-check before mapping.
List<Map<String, dynamic>> asJsonList(Object? data, {String? endpoint}) {
  if (data is List) {
    try {
      return data.whereType<Map>().map(Map<String, dynamic>.from).toList();
    } on TypeError {
      final suffix = endpoint == null ? '' : ' from $endpoint';
      throw FormatException(
        'Expected JSON objects with string keys$suffix',
      );
    }
  }
  if (data == null) return const [];
  final suffix = endpoint == null ? '' : ' from $endpoint';
  throw FormatException(
    'Expected a JSON array response$suffix '
    'but received ${data.runtimeType}',
  );
}

/// Reads an integer field from a JSON map, falling back to [fallback] when the
/// value is absent or not a finite, non-negative integer.
int asIntField(Map<String, dynamic> json, String key, {int fallback = 0}) {
  final value = json[key];
  if (value is int && value >= 0) return value;
  if (value is num && value.isFinite && value >= 0) return value.toInt();
  if (value is String) {
    final trimmed = value.trim();
    final parsed = int.tryParse(trimmed);
    if (parsed != null && parsed >= 0) return parsed;
    // Some serializers emit integral doubles as strings ("12.0"); accept them
    // while still rejecting fractional/negative/non-finite values.
    final asDouble = double.tryParse(trimmed);
    if (asDouble != null && asDouble.isFinite && asDouble >= 0) {
      return asDouble.toInt();
    }
  }
  return fallback;
}

/// Reads a trimmed string field from a JSON map, returning [fallback] when the
/// value is absent or not a string. Useful for optional metadata fields that
/// the UI renders directly.
String asStringField(
  Map<String, dynamic> json,
  String key, {
  String fallback = '',
}) {
  final value = json[key];
  if (value is String) {
    final trimmed = value.trim();
    return trimmed.isEmpty ? fallback : trimmed;
  }
  return fallback;
}

/// Reads a finite double field, accepting numeric strings, and falls back to
/// [fallback] for null/invalid values so gauges never receive NaN.
double asDoubleField(
  Map<String, dynamic> json,
  String key, {
  double fallback = 0,
}) {
  final value = json[key];
  if (value is num && value.isFinite) return value.toDouble();
  if (value is String) {
    final parsed = double.tryParse(value.trim());
    if (parsed != null && parsed.isFinite) return parsed;
  }
  return fallback;
}

/// Reads a boolean field, tolerating 0/1 and "true"/"false" strings that some
/// serializers emit instead of native booleans.
bool asBoolField(
  Map<String, dynamic> json,
  String key, {
  bool fallback = false,
}) {
  final value = json[key];
  if (value is bool) return value;
  if (value is num && value.isFinite) return value != 0;
  if (value is String) {
    final normalized = value.trim().toLowerCase();
    if (normalized == 'true' || normalized == '1') return true;
    if (normalized == 'false' || normalized == '0') return false;
  }
  return fallback;
}

final RegExp _isoDateParts = RegExp(
  r'^(\d{4})-(\d{2})-(\d{2})'
  r'(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?'
  r'(?:Z|([+-])(\d{2}):?(\d{2}))?)?$',
);

/// Reads an ISO-8601 date field, falling back when the value is absent,
/// unparseable, or names an impossible calendar date so list rendering never
/// throws on malformed timestamps or silently rolls dates into another month.
DateTime? asDateField(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value is! String) return null;
  final trimmed = value.trim();
  final parsed = DateTime.tryParse(trimmed);
  if (parsed == null) return null;
  final match = _isoDateParts.firstMatch(trimmed);
  if (match == null) return null;
  final year = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final day = int.parse(match.group(3)!);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  final calendar = DateTime.utc(year, month, day);
  if (calendar.year != year ||
      calendar.month != month ||
      calendar.day != day) {
    return null;
  }
  final hour = match.group(4);
  final minute = match.group(5);
  final second = match.group(6);
  if (hour != null && (int.parse(hour) > 23 || int.parse(minute!) > 59)) {
    return null;
  }
  if (second != null && int.parse(second) > 59) return null;
  // Validate the numeric timezone offset too; Dart's parser accepts some
  // impossible offsets (e.g. +99:99) that should be rejected as malformed.
  final offsetHour = match.group(8);
  final offsetMinute = match.group(9);
  if (offsetHour != null &&
      (int.parse(offsetHour) > 23 || int.parse(offsetMinute!) > 59)) {
    return null;
  }
  return parsed;
}
