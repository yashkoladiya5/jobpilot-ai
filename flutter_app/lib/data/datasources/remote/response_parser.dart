/// Shared response-shape validation for the remote data sources.
///
/// Dio decodes JSON into `Map<String, dynamic>` in the common case, but some
/// adapters and error paths surface loosely-typed maps, empty strings, or
/// `null`. Normalizing here turns those surprises into a catchable
/// [FormatException] instead of an uncaught `TypeError`.
Map<String, dynamic> asJsonMap(Object? data, {String? endpoint}) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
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
    return data.whereType<Map>().map(Map<String, dynamic>.from).toList();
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
    final parsed = int.tryParse(value.trim());
    if (parsed != null && parsed >= 0) return parsed;
  }
  return fallback;
}
