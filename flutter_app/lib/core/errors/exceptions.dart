/// Base contract implemented by every domain exception so callers can
/// handle them uniformly via [AppException.message] and [AppException.statusCode].
abstract class AppException implements Exception {
  final String message;
  final int? statusCode;

  const AppException({required this.message, this.statusCode});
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
  String toString() => 'ValidationException: $message (statusCode: $statusCode)';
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
  String toString() => 'AiProcessingException: $message (statusCode: $statusCode, modelError: $modelError)';
}

class TimeoutException extends AppException {
  const TimeoutException({required super.message, super.statusCode});

  @override
  String toString() => 'TimeoutException: $message (statusCode: $statusCode)';
}

class PermissionException extends AppException {
  const PermissionException({required super.message, super.statusCode});

  @override
  String toString() => 'PermissionException: $message (statusCode: $statusCode)';
}

class RateLimitException extends AppException {
  const RateLimitException({required super.message, super.statusCode});

  @override
  String toString() => 'RateLimitException: $message (statusCode: $statusCode)';
}
