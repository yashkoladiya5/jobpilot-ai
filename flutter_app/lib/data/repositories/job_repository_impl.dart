import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/job_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

/// Concrete implementation of the JobRepository.
/// Interacts with the remote API to manage user job applications.
@LazySingleton(as: JobRepository)
class JobRepositoryImpl implements JobRepository {
  final JobRemoteDataSource _remoteDataSource;

  JobRepositoryImpl(this._remoteDataSource);

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs() {
    return _guard(() async {
      final response = await _remoteDataSource.getJobs();
      return _envelopeList(
        response,
        JobApplication.fromJson,
        fallbackMessage: 'Failed to load jobs',
      ).fold(
        (failure) => Left<Failure, List<JobApplication>>(failure),
        (jobs) {
          // Fallback local sorting to ensure newest applications are shown
          // first in case the backend doesn't sort them correctly.
          jobs.sort((a, b) => b.appliedDate.compareTo(a.appliedDate));
          return Right<Failure, List<JobApplication>>(jobs);
        },
      );
    });
  }

  @override
  Future<Either<Failure, JobApplication>> getJobById(String id) async {
    final jobId = id.trim();
    if (jobId.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job id cannot be empty'),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.getJobById(jobId);
      return _envelopeObject(
        response,
        JobApplication.fromJson,
        fallbackMessage: 'Job not found',
      );
    });
  }

  @override
  Future<Either<Failure, JobApplication>> createJob(
    CreateJobParams params,
  ) async {
    final companyName = params.companyName.trim();
    final role = params.role.trim();
    if (companyName.isEmpty || role.isEmpty) {
      return const Left(
        Failure.validationFailure(
          message: 'Company name and role are required',
        ),
      );
    }
    final jobUrl = _clean(params.jobUrl);
    final urlError = _validateUrl(jobUrl);
    if (urlError != null) {
      return Left(Failure.validationFailure(message: urlError));
    }
    return _guard(() async {
      final data = {
        'companyName': companyName,
        'role': role,
        'jobUrl': ?jobUrl,
        if (_clean(params.salaryRange) != null)
          'salaryRange': _clean(params.salaryRange),
        if (_clean(params.location) != null)
          'location': _clean(params.location),
        if (params.status != null) 'status': params.status!.value,
        if (_clean(params.notes) != null) 'notes': _clean(params.notes),
        if (_clean(params.resumeId) != null)
          'resumeId': _clean(params.resumeId),
        if (params.appliedDate != null)
          'appliedDate': params.appliedDate!.toIso8601String(),
      };
      final response = await _remoteDataSource.createJob(data);
      return _envelopeObject(
        response,
        JobApplication.fromJson,
        fallbackMessage: 'Failed to create job',
      );
    });
  }

  @override
  Future<Either<Failure, JobApplication>> updateJob(
    String id,
    UpdateJobParams params,
  ) async {
    final jobId = id.trim();
    if (jobId.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job id cannot be empty'),
      );
    }
    final jobUrl = _clean(params.jobUrl);
    final urlError = _validateUrl(jobUrl);
    if (urlError != null) {
      return Left(Failure.validationFailure(message: urlError));
    }
    final data = <String, dynamic>{
      if (_clean(params.companyName) != null)
        'companyName': _clean(params.companyName),
      if (_clean(params.role) != null) 'role': _clean(params.role),
      'jobUrl': ?jobUrl,
      if (_clean(params.salaryRange) != null)
        'salaryRange': _clean(params.salaryRange),
      if (_clean(params.location) != null)
        'location': _clean(params.location),
      if (params.status != null) 'status': params.status!.value,
      if (_clean(params.notes) != null) 'notes': _clean(params.notes),
      if (_clean(params.resumeId) != null)
        'resumeId': _clean(params.resumeId),
      if (params.appliedDate != null)
        'appliedDate': params.appliedDate!.toIso8601String(),
    };
    if (data.isEmpty) {
      return const Left(
        Failure.validationFailure(
          message: 'No changes were provided to update',
        ),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.updateJob(jobId, data);
      return _envelopeObject(
        response,
        JobApplication.fromJson,
        fallbackMessage: 'Failed to update job',
      );
    });
  }

  @override
  Future<Either<Failure, void>> deleteJob(String id) async {
    final jobId = id.trim();
    if (jobId.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Job id cannot be empty'),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.deleteJob(jobId);
      return _envelopeVoid(response, 'Failed to delete job');
    });
  }

  @override
  Future<Either<Failure, Map<String, dynamic>>> getJobsAnalytics() {
    return _guard(() async {
      final response = await _remoteDataSource.getJobsAnalytics();
      final apiResponse = ApiResponseModel<Map<String, dynamic>>.fromJson(
        response,
        _parseMap,
      );
      if (apiResponse.isFailure) {
        return Left(
          _envelopeFailure(apiResponse, 'Failed to load job analytics'),
        );
      }
      return Right(apiResponse.data ?? <String, dynamic>{});
    });
  }

  @override
  Future<Either<Failure, List<JobApplication>>> searchJobs(String query) async {
    final searchQuery = query.trim();
    if (searchQuery.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Search query cannot be empty'),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.searchJobs(searchQuery);
      return _envelopeList(
        response,
        JobApplication.fromJson,
        fallbackMessage: 'Job search failed',
      );
    });
  }
}

Future<Either<Failure, T>> _guard<T>(
  Future<Either<Failure, T>> Function() action,
) async {
  try {
    return await action();
  } on DioException catch (e) {
    return Left(mapDioError(e));
  } on FormatException catch (e) {
    return Left(
      Failure.serverFailure(message: 'Invalid server response: ${e.message}'),
    );
  } catch (e) {
    return Left(Failure.unknownFailure(message: 'Unexpected error: $e'));
  }
}

/// Trims optional text fields, treating blank strings as absent so empty
/// values are never sent to the backend.
String? _clean(String? value) {
  final trimmed = value?.trim();
  return (trimmed == null || trimmed.isEmpty) ? null : trimmed;
}

/// Returns a validation message when [value] is not an http(s) URL.
String? _validateUrl(String? value, {String fieldName = 'Job URL'}) {
  if (value == null) return null;
  final uri = Uri.tryParse(value);
  if (uri == null || !uri.hasScheme || !uri.hasAuthority) {
    return '$fieldName must be a valid link (e.g. https://example.com/job)';
  }
  final scheme = uri.scheme.toLowerCase();
  if (scheme != 'http' && scheme != 'https') {
    return '$fieldName must start with http:// or https://';
  }
  return null;
}

Map<String, dynamic> _parseMap(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  throw const FormatException('Expected a JSON object in the response data');
}

List<T> _parseList<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) {
  if (data is! List) {
    throw const FormatException('Expected a JSON array in the response data');
  }
  return data
      .whereType<Map>()
      .map((item) => fromJson(Map<String, dynamic>.from(item)))
      .toList();
}

T _parseObject<T>(
  dynamic data,
  T Function(Map<String, dynamic> json) fromJson,
) =>
    fromJson(_parseMap(data));

Failure _envelopeFailure(
  ApiResponseModel<dynamic> apiResponse,
  String fallbackMessage,
) {
  final message = apiResponse.message.trim();
  return Failure.serverFailure(
    message: message.isNotEmpty ? message : fallbackMessage,
  );
}

Either<Failure, T> _envelopeObject<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<T>.fromJson(
    response,
    (data) => _parseObject(data, fromJson),
  );
  final data = apiResponse.data;
  if (data == null) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(data);
}

Either<Failure, List<T>> _envelopeList<T>(
  Map<String, dynamic> response,
  T Function(Map<String, dynamic> json) fromJson, {
  required String fallbackMessage,
}) {
  final apiResponse = ApiResponseModel<List<T>>.fromJson(
    response,
    (data) => _parseList(data, fromJson),
  );
  if (apiResponse.isFailure) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return Right(apiResponse.data ?? []);
}

Either<Failure, void> _envelopeVoid(
  Map<String, dynamic> response,
  String fallbackMessage,
) {
  final apiResponse =
      ApiResponseModel<dynamic>.fromJson(response, (data) => data);
  if (apiResponse.isFailure) {
    return Left(_envelopeFailure(apiResponse, fallbackMessage));
  }
  return const Right(null);
}
