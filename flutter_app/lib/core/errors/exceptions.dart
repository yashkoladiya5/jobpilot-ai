/// Base contract implemented by every domain exception so callers can
/// handle them uniformly via [AppException.message] and [AppException.statusCode].
abstract class AppException implements Exception {
  final String message;
  final int? statusCode;

  const AppException({required this.message, this.statusCode});

  /// True when retrying the same operation could reasonably succeed.
  bool get isRetryable =>
      this is NetworkException ||
      this is TimeoutException ||
      this is RateLimitException ||
      this is ServerException;

  /// True when the failure is caused by a missing resource rather than a
  /// transport or server problem.
  bool get isNotFound => this is NotFoundException;

  /// True when the operation was rejected because of a write conflict.
  bool get isConflict => this is ConflictException;

  /// True when the caller exceeded a rate limit and should back off.
  bool get isRateLimited => this is RateLimitException;

  /// True when the user must sign in again to continue.
  bool get isAuthRelated => this is AuthException || statusCode == 401;

  /// True when the request payload was rejected by validation or a conflict.
  bool get isValidationRelated =>
      this is ValidationException || this is ConflictException;

  /// True when the failure originated from the server or an upstream fault.
  bool get isServerError =>
      this is ServerException ||
      (statusCode != null && statusCode! >= 500 && statusCode! < 600);

  /// Never-empty copy safe to show to end users.
  String get userMessage {
    final trimmed = message.trim();
    return trimmed.isEmpty
        ? 'Something went wrong. Please try again.'
        : trimmed;
  }
}

class ServerException extends AppException {
  const ServerException({required super.message, super.statusCode});

  @override
  String toString() => 'ServerException: $message (statusCode: $statusCode)';
}

class NetworkException extends AppException {
  const NetworkException({required super.message, super.statusCode});

  @override
  String toString() => 'NetworkException: $message (statusCode: $statusCode)';
}

class AuthException extends AppException {
  const AuthException({required super.message, super.statusCode});

  @override
  String toString() => 'AuthException: $message (statusCode: $statusCode)';
}

class ValidationException extends AppException {
  const ValidationException({required super.message, super.statusCode});

  @override
  String toString() =>
      'ValidationException: $message (statusCode: $statusCode)';
}

class CacheException extends AppException {
  const CacheException({required super.message, super.statusCode});

  @override
  String toString() => 'CacheException: $message (statusCode: $statusCode)';
}

class AiProcessingException extends AppException {
  final String? modelError;

  const AiProcessingException({
    required super.message,
    super.statusCode,
    this.modelError,
  });

  @override
  String toString() =>
      'AiProcessingException: $message (statusCode: $statusCode, modelError: $modelError)';
}

class TimeoutException extends AppException {
  const TimeoutException({required super.message, super.statusCode});

  @override
  String toString() => 'TimeoutException: $message (statusCode: $statusCode)';
}

class PermissionException extends AppException {
  const PermissionException({required super.message, super.statusCode});

  @override
  String toString() =>
      'PermissionException: $message (statusCode: $statusCode)';
}

class RateLimitException extends AppException {
  /// Seconds the caller should wait before retrying, when provided.
  final int? retryAfterSeconds;

  const RateLimitException({
    required super.message,
    super.statusCode,
    this.retryAfterSeconds,
  });

  /// Parses a `Retry-After` header, which may be a number of seconds or an
  /// HTTP date. Returns null when the value is absent or unusable so callers
  /// can fall back to a generic "try again later" message.
  static int? parseRetryAfter(String? header) {
    final raw = header?.trim();
    if (raw == null || raw.isEmpty) return null;
    const maxRetryAfterSeconds = 24 * 60 * 60;
    int clamp(int seconds) => seconds < 0
        ? 0
        : (seconds > maxRetryAfterSeconds ? maxRetryAfterSeconds : seconds);
    final seconds = int.tryParse(raw);
    if (seconds != null) return clamp(seconds);
    final date = DateTime.tryParse(raw);
    if (date == null) return null;
    return clamp(date.difference(DateTime.now()).inSeconds);
  }

  /// How long the caller should wait before retrying, or null when the
  /// server did not provide a usable hint.
  Duration? get retryAfter =>
      retryAfterSeconds == null ? null : Duration(seconds: retryAfterSeconds!);

  /// Short, user-facing wait copy, e.g. "Try again in 30s." or the fallback.
  String get retryCopy {
    final seconds = retryAfterSeconds;
    if (seconds == null || seconds <= 0) return 'Please try again later.';
    return 'Try again in ${seconds}s.';
  }

  @override
  String toString() =>
      'RateLimitException: $message (statusCode: $statusCode, '
      'retryAfter: $retryAfterSeconds)';
}

/// Raised when the requested resource does not exist (HTTP 404).
class NotFoundException extends AppException {
  const NotFoundException({required super.message, super.statusCode});

  @override
  String toString() => 'NotFoundException: $message (statusCode: $statusCode)';
}

/// Raised when a write conflicts with existing data (HTTP 409).
class ConflictException extends AppException {
  const ConflictException({required super.message, super.statusCode});

  @override
  String toString() => 'ConflictException: $message (statusCode: $statusCode)';
}
