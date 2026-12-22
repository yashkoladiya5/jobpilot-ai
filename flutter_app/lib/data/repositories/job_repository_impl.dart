import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/job_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';

/// Concrete implementation of the JobRepository.
/// Interacts with the remote API to manage user job applications.
@LazySingleton(as: JobRepository)
class JobRepositoryImpl implements JobRepository {
  final JobRemoteDataSource _remoteDataSource;

  JobRepositoryImpl(this._remoteDataSource);

  Future<Either<Failure, List<JobApplication>>>? _inFlightJobs;

  @override
  Future<Either<Failure, List<JobApplication>>> getJobs() {
    // Parallel widgets share one list request instead of stampeding the API.
    final inFlight = _inFlightJobs;
    if (inFlight != null) return inFlight;
    final request = _fetchJobs();
    _inFlightJobs = request;
    return request.whenComplete(() {
      if (identical(_inFlightJobs, request)) _inFlightJobs = null;
    });
  }

  Future<Either<Failure, List<JobApplication>>> _fetchJobs() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getJobs();
      return wrapEnvelopeList(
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getJobById(jobId);
      return wrapEnvelopeObject(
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
    return guardRepositoryCall(() async {
      // Compute each cleaned field once: the previous map literal called
      // _clean twice per optional field (once for the guard, once for the
      // value), which is wasted work and easy to drift out of sync.
      final salaryRange = _clean(params.salaryRange);
      final location = _clean(params.location);
      final notes = _clean(params.notes);
      final resumeId = _clean(params.resumeId);
      final data = {
        'companyName': companyName,
        'role': role,
        'jobUrl': ?jobUrl,
        'salaryRange': ?salaryRange,
        'location': ?location,
        if (params.status != null) 'status': params.status!.value,
        'notes': ?notes,
        'resumeId': ?resumeId,
        if (params.appliedDate != null)
          'appliedDate': params.appliedDate!.toIso8601String(),
      };
      final response = await _remoteDataSource.createJob(data);
      return wrapEnvelopeObject(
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
    final companyName = _clean(params.companyName);
    final role = _clean(params.role);
    final salaryRange = _clean(params.salaryRange);
    final location = _clean(params.location);
    final notes = _clean(params.notes);
    final resumeId = _clean(params.resumeId);
    final data = <String, dynamic>{
      'companyName': ?companyName,
      'role': ?role,
      'jobUrl': ?jobUrl,
      'salaryRange': ?salaryRange,
      'location': ?location,
      if (params.status != null) 'status': params.status!.value,
      'notes': ?notes,
      'resumeId': ?resumeId,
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.updateJob(jobId, data);
      return wrapEnvelopeObject(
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.deleteJob(jobId);
      return wrapEnvelopeVoid(response, 'Failed to delete job');
    });
  }

  @override
  Future<Either<Failure, Map<String, dynamic>>> getJobsAnalytics() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getJobsAnalytics();
      final apiResponse = ApiResponseModel<Map<String, dynamic>>.fromJson(
        response,
        parseJsonMap,
      );
      if (apiResponse.isFailure) {
        return Left(
          envelopeFailure(apiResponse, 'Failed to load job analytics'),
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.searchJobs(searchQuery);
      return wrapEnvelopeList(
        response,
        JobApplication.fromJson,
        fallbackMessage: 'Job search failed',
      );
    });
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
  if (uri.userInfo.isNotEmpty) {
    return '$fieldName must not contain credentials';
  }
  if (uri.host.isEmpty) {
    return '$fieldName must be a valid link (e.g. https://example.com/job)';
  }
  return null;
}


