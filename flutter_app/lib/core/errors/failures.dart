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
        orElse: () => false,
      );

  /// Never-empty copy safe to render directly in the UI.
  String get userMessage {
    final trimmed = message.trim();
    return trimmed.isEmpty ? 'Something went wrong. Please try again.' : trimmed;
  }
}
