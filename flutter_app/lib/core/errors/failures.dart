import 'package:freezed_annotation/freezed_annotation.dart';

part 'failures.freezed.dart';

@freezed
sealed class Failure with _$Failure {
  const factory Failure.serverFailure({
    required String message,
    int? code,
  }) = ServerFailure;

  const factory Failure.networkFailure({
    required String message,
    int? code,
  }) = NetworkFailure;

  const factory Failure.authFailure({
    required String message,
    int? code,
  }) = AuthFailure;

  const factory Failure.validationFailure({
    required String message,
    int? code,
  }) = ValidationFailure;

  const factory Failure.cacheFailure({
    required String message,
    int? code,
  }) = CacheFailure;

  const factory Failure.notFoundFailure({
    required String message,
    int? code,
  }) = NotFoundFailure;

  const factory Failure.timeoutFailure({
    required String message,
    int? code,
  }) = TimeoutFailure;

  const factory Failure.aiProcessingFailure({
    required String message,
    int? code,
  }) = AiProcessingFailure;

  const factory Failure.rateLimitFailure({
    required String message,
    int? code,
  }) = RateLimitFailure;

  const factory Failure.permissionFailure({
    required String message,
    int? code,
  }) = PermissionFailure;

  const factory Failure.unknownFailure({
    required String message,
    int? code,
  }) = UnknownFailure;

  const factory Failure.databaseFailure({
    required String message,
    int? code,
  }) = DatabaseFailure;
  
  const factory Failure.unauthorizedFailure({
    required String message,
    int? code,
  }) = UnauthorizedFailure;
}

/// Presentation-friendly helpers shared by every failure variant.
extension FailureX on Failure {
  /// True when the user must sign in again to continue.
  bool get isAuthRelated => maybeMap(
        authFailure: (_) => true,
        unauthorizedFailure: (_) => true,
        orElse: () => false,
      );

  /// True when retrying the same request could reasonably succeed.
  bool get isRetryable => maybeMap(
        networkFailure: (_) => true,
        timeoutFailure: (_) => true,
        rateLimitFailure: (_) => true,
        serverFailure: (_) => true,
        databaseFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the failure was caused by connectivity rather than by the
  /// request itself, e.g. to decide whether to show an offline banner.
  bool get isConnectivityRelated => maybeMap(
        networkFailure: (_) => true,
        timeoutFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the requested resource is gone and retrying cannot help.
  bool get isNotFound => maybeMap(
        notFoundFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the failure was a permission/forbidden response.
  bool get isPermissionRelated => maybeMap(
        permissionFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the request payload was rejected (validation or conflict).
  bool get isValidationRelated => maybeMap(
        validationFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the failure was a rate-limit response with optional wait copy.
  bool get isRateLimited => maybeMap(
        rateLimitFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the failure was explicitly unauthorized (401).
  bool get isUnauthorized => maybeMap(
        unauthorizedFailure: (_) => true,
        orElse: () => false,
      );

  /// HTTP-ish status associated with the failure, when available.
  int? get statusCode => maybeMap(
        serverFailure: (value) => value.code,
        networkFailure: (value) => value.code,
        authFailure: (value) => value.code,
        validationFailure: (value) => value.code,
        cacheFailure: (value) => value.code,
        notFoundFailure: (value) => value.code,
        timeoutFailure: (value) => value.code,
        aiProcessingFailure: (value) => value.code,
        rateLimitFailure: (value) => value.code,
        permissionFailure: (value) => value.code,
        unknownFailure: (value) => value.code,
        databaseFailure: (value) => value.code,
        unauthorizedFailure: (value) => value.code,
        orElse: () => null,
      );

  /// True when the failure indicates the AI service could not complete a
  /// request; screens use this to offer a "try again" affordance.
  bool get isAiRelated => maybeMap(
        aiProcessingFailure: (_) => true,
        orElse: () => false,
      );

  /// True when the failure is transient enough to warrant an automatic retry
  /// with backoff (network/timeout/rate-limit), excluding hard 5xx faults.
  bool get isTransient => maybeMap(
        networkFailure: (_) => true,
        timeoutFailure: (_) => true,
        rateLimitFailure: (_) => true,
        orElse: () => false,
      );

  /// Never-empty copy safe to render directly in the UI.
  String get userMessage {
    final trimmed = message.trim();
    return trimmed.isEmpty ? 'Something went wrong. Please try again.' : trimmed;
  }
}
