import 'package:dio/dio.dart';

import 'exceptions.dart';
import 'failures.dart';

/// Maps a [DioException] whose embedded error is a domain exception
/// (or none) to the corresponding [Failure].
Failure mapDioError(
  DioException e, {
  String fallbackMessage = 'An unexpected error occurred',
}) {
  if (e.error is AppException) {
    return _fromAppException(e.error as AppException);
  }
  // Timeouts without an embedded domain exception still deserve a precise
  // failure type instead of a generic server failure.
  if (_isTimeout(e)) {
    return const Failure.timeoutFailure(
      message: 'The request took too long to complete. Please try again.',
      code: 408,
    );
  }
  // Connection failures raised outside DioClient's interceptor (for example
  // from a repository-owned Dio instance) must not be reported as 5xx server
  // faults; retry copy should point at the network.
  if (e.type == DioExceptionType.connectionError ||
      e.type == DioExceptionType.badCertificate ||
      // `unknown` is Dio's default type and is also used when a server
      // responded with an error envelope; only treat it as a transport
      // failure when there is no HTTP response to classify.
      (e.type == DioExceptionType.unknown && e.response == null)) {
    return Failure.networkFailure(
      message: 'Could not reach the server. Check your connection and retry.',
      code: e.response?.statusCode,
    );
  }
  // Prefer the backend's human-readable message (which the error handler and
  // validation middleware place in the `{ success, message, ... }` envelope)
  // over the generic dio-derived message, so users see the real explanation.
  final backendMessage = _backendMessage(e);
  final message = backendMessage ?? e.message ?? fallbackMessage;
  final code = e.response?.statusCode;
  // Fall back to status-code classification for errors that were not already
  // converted into domain exceptions by the Dio interceptor.
  switch (code) {
    case 401:
      return Failure.authFailure(message: message, code: code);
    case 403:
      return Failure.permissionFailure(message: message, code: code);
    case 404:
      return Failure.notFoundFailure(message: message, code: code);
    case 408:
      return Failure.timeoutFailure(message: message, code: code);
    case 409:
    case 422:
      return Failure.validationFailure(message: message, code: code);
    case 429:
      return Failure.rateLimitFailure(message: message, code: code);
    default:
      return Failure.serverFailure(message: message, code: code);
  }
}

bool _isTimeout(DioException e) {
  switch (e.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
      return true;
    default:
      return false;
  }
}

Failure _fromAppException(AppException error) {
  final message = error.message;
  final code = error.statusCode;
  if (error is AuthException) {
    return Failure.authFailure(message: message, code: code);
  }
  if (error is ValidationException) {
    return Failure.validationFailure(message: message, code: code);
  }
  if (error is NetworkException) {
    return Failure.networkFailure(message: message, code: code);
  }
  if (error is CacheException) {
    return Failure.cacheFailure(message: message, code: code);
  }
  if (error is TimeoutException) {
    return Failure.timeoutFailure(message: message, code: code);
  }
  if (error is RateLimitException) {
    return Failure.rateLimitFailure(message: message, code: code);
  }
  if (error is PermissionException) {
    return Failure.permissionFailure(message: message, code: code);
  }
  if (error is NotFoundException) {
    return Failure.notFoundFailure(message: message, code: code);
  }
  if (error is ConflictException) {
    return Failure.validationFailure(message: message, code: code);
  }
  if (error is AiProcessingException) {
    return Failure.aiProcessingFailure(message: message, code: code);
  }
  return Failure.serverFailure(message: message, code: code);
}

/// Extracts the human-readable `message` the backend included in its error
/// envelope, returning null when absent or malformed so callers fall back to
/// the generic dio message.
String? _backendMessage(DioException e) {
  final data = e.response?.data;
  // Response bodies are often typed as Map<dynamic, dynamic>; use a generic
  // map check so those envelopes still surface their message.
  if (data is Map) {
    final message = data['message'];
    if (message is String && message.trim().isNotEmpty) {
      return message.trim();
    }
    final errors = data['errors'];
    if (errors is List) {
      for (final entry in errors) {
        if (entry is Map && entry['message'] is String) {
          final trimmed = (entry['message'] as String).trim();
          if (trimmed.isNotEmpty) return trimmed;
        }
      }
    }
  }
  if (data is String &&
      data.trim().isNotEmpty &&
      !data.trim().startsWith('<')) {
    return data.trim();
  }
  return null;
}

/// True when an HTTP status represents a transient failure worth retrying.
/// Shared with callers that only have a status code (e.g. cached failures).
bool isRetryableStatusCode(int? status) {
  if (status == null) return false;
  return status == 408 || status == 429 || (status >= 500 && status < 600);
}

/// True when a transport error is transient and the same request may succeed
/// on retry: timeouts, connection failures, 429, and 5xx responses.
bool isRetryableDioError(DioException error) {
  switch (error.type) {
    case DioExceptionType.connectionTimeout:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.connectionError:
      return true;
    default:
      // Delegate to the shared status policy so both entry points agree;
      // the hand-rolled copy missed 408 Request Timeout.
      return isRetryableStatusCode(error.response?.statusCode);
  }
}
