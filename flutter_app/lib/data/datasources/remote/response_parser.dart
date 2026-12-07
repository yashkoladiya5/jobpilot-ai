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
