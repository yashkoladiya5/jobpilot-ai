import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';

/// Shared envelope parsing for every remote repository.
///
/// The backend always responds with `{ success, message, data, errors }`.
/// Keeping the parsing and failure mapping in one place guarantees that all
/// repositories surface identical messages and never throw on malformed
/// payloads.

Map<String, dynamic> parseJsonMap(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) {
    try {
      return Map<String, dynamic>.from(data);
    } on TypeError {
      // Normalize non-string keys into FormatException so repository guards
      // report an invalid server response instead of an unknown error.
      throw const FormatException(
        'Expected JSON object keys to be strings in the response data',
      );
    }
  }
  throw const FormatException('Expected a JSON object in the response data');
}

List<T> parseJsonList<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) {
  if (data is! List) {
    throw const FormatException('Expected a JSON array in the response data');
  }
  final result = <T>[];
  for (final item in data.whereType<Map>()) {
    try {
      result.add(fromJson(Map<String, dynamic>.from(item)));
    } on TypeError {
      throw const FormatException(
        'Expected JSON object keys to be strings in the response data',
      );
    }
  }
  return result;
}

T parseJsonObject<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) => fromJson(parseJsonMap(data));

/// Server-side failure derived from a failed envelope, preferring the
/// backend's human-readable message and falling back to caller copy.
Failure envelopeFailure(
  ApiResponseModel<dynamic> apiResponse,
  String fallbackMessage,
) {
  final message = apiResponse.errorMessageOr(fallbackMessage).trim();
  return Failure.serverFailure(
    message: message.isEmpty ? fallbackMessage : message,
  );
}

Either<Failure, T> wrapEnvelopeObject<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<T>.fromJson(
    response,
    (data) => parseJsonObject(data, fromJson),
  );
  // Respect the envelope's success flag even when a payload happens to be
  // present; a failed response must never be treated as valid data.
  if (apiResponse.isFailure) {
    return Left(envelopeFailure(apiResponse, fallbackMessage));
  }
  final data = apiResponse.data;
  if (data == null) {
    return Left(envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(data);
}

Either<Failure, List<T>> wrapEnvelopeList<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<List<T>>.fromJson(
    response,
    (data) => parseJsonList(data, fromJson),
  );
  if (apiResponse.isFailure) {
    return Left(envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(apiResponse.data ?? <T>[]);
}

Either<Failure, Map<String, dynamic>> wrapEnvelopeMap(
  Map<String, dynamic> response, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<Map<String, dynamic>>.fromJson(
    response,
    parseJsonMap,
  );
  if (apiResponse.isFailure) {
    return Left(envelopeFailure(apiResponse, fallbackMessage));
  }
  final data = apiResponse.data;
  if (data == null) {
    return Left(envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(data);
}

/// Trims optional request fields, treating blank strings as absent.
String? cleanOptionalString(String? value) {
  final trimmed = value?.trim();
  return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
}

Either<Failure, void> wrapEnvelopeVoid(
  Map<String, dynamic> response,
  String fallbackMessage,
) {
  final apiResponse = ApiResponseModel<dynamic>.fromJson(
    response,
    (data) => data,
  );
  if (apiResponse.isFailure) {
    return Left(envelopeFailure(apiResponse, fallbackMessage));
  }
  return const Right(null);
}

/// Runs a repository call, translating transport and parsing exceptions into
/// domain failures. Never rethrows.
Future<Either<Failure, T>> guardRepositoryCall<T>(
  Future<Either<Failure, T>> Function() action,
) async {
  try {
    return await action();
  } on DioException catch (e) {
    return Left(mapDioError(e));
  } on ValidationException catch (e) {
    return Left(Failure.validationFailure(message: e.userMessage));
  } on FormatException catch (e) {
    return Left(
      Failure.serverFailure(message: 'Invalid server response: ${e.message}'),
    );
  } catch (e) {
    return Left(Failure.unknownFailure(message: 'Unexpected error: $e'));
  }
}

/// Trims a required path identifier, throwing a [FormatException] when blank
/// so [guardRepositoryCall] converts it into a typed validation failure.
String requirePathId(String? id, {String field = 'id'}) {
  final trimmed = id?.trim() ?? '';
  if (trimmed.isEmpty) {
    throw FormatException('$field is required');
  }
  return trimmed;
}

/// Cleans a list of optional user-provided strings, dropping blanks and
/// duplicates while preserving the original order.
List<String> cleanOptionalStrings(Iterable<String?> values) {
  final seen = <String>{};
  final result = <String>[];
  for (final value in values) {
    final trimmed = value?.trim() ?? '';
    if (trimmed.isEmpty) continue;
    if (seen.add(trimmed.toLowerCase())) result.add(trimmed);
  }
  return result;
}
