class ApiResponseModel<T> {
  final bool success;
  final String message;
  final T? data;
  final Map<String, dynamic>? meta;

  const ApiResponseModel({
    required this.success,
    required this.message,
    this.data,
    this.meta,
  });

  factory ApiResponseModel.fromJson(
    Map<String, dynamic> json,
    T Function(dynamic)? fromJsonT,
  ) {
    return ApiResponseModel(
      success: json['success'] as bool? ?? false,
      message: json['message'] as String? ?? '',
      data: json['data'] != null && fromJsonT != null
          ? fromJsonT(json['data'])
          : json['data'] as T?,
      meta: json['meta'] is Map<String, dynamic>
          ? json['meta'] as Map<String, dynamic>
          : null,
    );
  }

  /// True when the request failed according to the backend envelope.
  bool get isFailure => !success;

  /// True when the envelope reports success and carries a non-null payload.
  bool get hasData => success && data != null;

  /// The trimmed backend message, or [fallback] when it is blank.
  String messageOr(String fallback) {
    final trimmed = message.trim();
    return trimmed.isEmpty ? fallback : trimmed;
  }

  ApiResponseModel<R> mapData<R>(R Function(T data) transform) {
    final payload = data;
    return ApiResponseModel<R>(
      success: success,
      message: message,
      data: payload == null ? null : transform(payload),
      meta: meta,
    );
  }

  Map<String, dynamic> toJson() => {
        'success': success,
        'message': message,
        'data': data,
        'meta': meta,
      };
}
