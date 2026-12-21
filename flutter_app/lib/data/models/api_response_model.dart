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
    final rawData = json['data'];
    try {
      return ApiResponseModel(
        success: json['success'] == true,
        message: json['message'] is String ? json['message'] as String : '',
        data: rawData != null && fromJsonT != null
            ? fromJsonT(rawData)
            : rawData as T?,
        meta: _parseMeta(json['meta']),
        errors: _parseErrors(json['errors']),
      );
    } on TypeError {
      // Normalize a mismatched payload into the same FormatException the
      // repository guard already understands, instead of an uncaught cast.
      throw const FormatException('Unexpected shape in response data');
    }
  }

  /// Normalizes a loosely typed `meta` map into a string-keyed map, dropping
  /// non-string keys instead of failing the whole response.
  static Map<String, dynamic>? _parseMeta(dynamic raw) {
    if (raw is! Map) return null;
    final result = <String, dynamic>{};
    raw.forEach((key, value) {
      if (key is String) result[key] = value;
    });
    return result;
  }

  /// Normalizes the backend `errors` payload (a list of strings or objects with
  /// a `message` field) into a flat list of human-readable messages.
  static List<String> _parseErrors(dynamic raw) {
    if (raw is! List) return const <String>[];
    // A malformed or hostile backend could return thousands of messages; cap
    // the list so error UI stays readable and bounded.
    const maxErrors = 20;
    final messages = <String>[];
    final seen = <String>{};
    for (final entry in raw) {
      if (messages.length >= maxErrors) break;
      String? message;
      if (entry is String && entry.trim().isNotEmpty) {
        message = entry.trim();
      } else if (entry is Map) {
        final rawMessage = entry['message'];
        if (rawMessage is String && rawMessage.trim().isNotEmpty) {
          message = rawMessage.trim();
        }
      }
      // Drop duplicate field errors so a repeated validation message does not
      // crowd out distinct errors within the cap.
      if (message != null && seen.add(message.toLowerCase())) {
        messages.add(message);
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

  /// Reads an integer from [meta] defensively, falling back when absent.
  int metaInt(String key, int fallback) => metaNumber(key, fallback).toInt();

  /// Reads a trimmed string from [meta], falling back when absent.
  String metaString(String key, String fallback) {
    final value = meta?[key];
    if (value is String && value.trim().isNotEmpty) return value.trim();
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
