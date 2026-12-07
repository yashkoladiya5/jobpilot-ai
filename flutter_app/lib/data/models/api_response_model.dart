class ApiResponseModel<T> {
  final bool success;
  final String message;
  final T? data;
  final Map<String, dynamic>? meta;

  /// Field-level validation errors returned by the backend, if any.
  final List<String> errors;

  const ApiResponseModel({
    required this.success,
    required this.message,
    this.data,
    this.meta,
    this.errors = const <String>[],
  });

  factory ApiResponseModel.fromJson(
    Map<String, dynamic> json,
    T Function(dynamic)? fromJsonT,
  ) {
    return ApiResponseModel(
      success: json['success'] == true,
      message: json['message'] is String ? json['message'] as String : '',
      data: json['data'] != null && fromJsonT != null
          ? fromJsonT(json['data'])
          : json['data'] as T?,
      meta: json['meta'] is Map<String, dynamic>
          ? json['meta'] as Map<String, dynamic>
          : null,
      errors: _parseErrors(json['errors']),
    );
  }

  /// Normalizes the backend `errors` payload (a list of strings or objects with
  /// a `message` field) into a flat list of human-readable messages.
  static List<String> _parseErrors(dynamic raw) {
    if (raw is! List) return const <String>[];
    final messages = <String>[];
    for (final entry in raw) {
      if (entry is String && entry.trim().isNotEmpty) {
        messages.add(entry.trim());
      } else if (entry is Map) {
        final message = entry['message'];
        if (message is String && message.trim().isNotEmpty) {
          messages.add(message.trim());
        }
      }
    }
    return messages;
  }

  /// True when the request failed according to the backend envelope.
  bool get isFailure => !success;

  /// True when the envelope reports success and carries a non-null payload.
  bool get hasData => success && data != null;

  /// The first field error, falling back to the envelope message and finally
  /// [fallback] so error UI never renders blank copy.
  String errorMessageOr(String fallback) {
    if (errors.isNotEmpty) return errors.first;
    return messageOr(fallback);
  }

  /// The trimmed backend message, or [fallback] when it is blank.
  String messageOr(String fallback) {
    final trimmed = message.trim();
    return trimmed.isEmpty ? fallback : trimmed;
  }

  /// Reads a numeric value from [meta] defensively, returning [fallback] when
  /// the key is absent or not a finite number.
  num metaNumber(String key, num fallback) {
    final value = meta?[key];
    if (value is num && value.isFinite) return value;
    if (value is String) {
      final parsed = num.tryParse(value);
      if (parsed != null && parsed.isFinite) return parsed;
    }
    return fallback;
  }

  ApiResponseModel<R> mapData<R>(R Function(T data) transform) {
    final payload = data;
    return ApiResponseModel<R>(
      success: success,
      message: message,
      data: payload == null ? null : transform(payload),
      meta: meta,
      errors: errors,
    );
  }

  Map<String, dynamic> toJson() => {
        'success': success,
        'message': message,
        'data': data,
        'meta': meta,
        if (errors.isNotEmpty) 'errors': errors,
      };
}
