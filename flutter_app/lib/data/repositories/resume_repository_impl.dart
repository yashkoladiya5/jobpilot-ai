import 'dart:io';

import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';

/// Concrete implementation of the ResumeRepository.
/// Uploads and manages resume files via the remote API.
@LazySingleton(as: ResumeRepository)
class ResumeRepositoryImpl implements ResumeRepository {
  final ResumeRemoteDataSource _remoteDataSource;

  ResumeRepositoryImpl(this._remoteDataSource);

  /// Mirrors the extension whitelist accepted by the backend upload
  /// endpoint, so unsupported files fail fast with a clear message
  /// instead of being rejected after a full multipart upload.
  static const _supportedExtensions = {'pdf', 'doc', 'docx', 'txt'};

  @override
  Future<Either<Failure, List<Resume>>> getResumes() {
    return _guard(() async {
      final response = await _remoteDataSource.getResumes();
      return _envelopeList(
        response,
        Resume.fromJson,
        fallbackMessage: 'Failed to load resumes',
      );
    });
  }

  @override
  Future<Either<Failure, Resume>> uploadResume(String filePath) async {
    final path = filePath.trim();
    if (path.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume file path cannot be empty'),
      );
    }
    final extension = path.toLowerCase().split('.').last;
    if (!_supportedExtensions.contains(extension)) {
      return const Left(
        Failure.validationFailure(
          message:
              'Unsupported resume format. Please upload a PDF, DOC, DOCX, or TXT file.',
        ),
      );
    }
    final file = File(path);
    if (!file.existsSync()) {
      return const Left(
        Failure.validationFailure(
          message: 'Resume file not found. Please pick the file again.',
        ),
      );
    }
    final sizeInBytes = file.lengthSync();
    if (sizeInBytes == 0) {
      return const Left(
        Failure.validationFailure(
          message: 'This file is empty. Please choose a resume with content.',
        ),
      );
    }
    if (sizeInBytes > AppConstants.maxResumeFileSizeBytes) {
      const limitMb = AppConstants.maxResumeFileSizeBytes ~/ (1024 * 1024);
      return const Left(
        Failure.validationFailure(
          message: 'Resume file is too large. Please upload a file under '
              '${limitMb}MB.',
        ),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.uploadResume(path);
      return _envelopeObject(
        response,
        Resume.fromJson,
        fallbackMessage: 'Failed to upload resume',
      );
    });
  }

  @override
  Future<Either<Failure, void>> deleteResume(String id) async {
    final resumeId = id.trim();
    if (resumeId.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.deleteResume(resumeId);
      return _envelopeVoid(response, 'Failed to delete resume');
    });
  }

  @override
  Future<Either<Failure, Resume>> setPrimaryResume(String id) async {
    final resumeId = id.trim();
    if (resumeId.isEmpty) {
      return const Left(
        Failure.validationFailure(message: 'Resume id cannot be empty'),
      );
    }
    return _guard(() async {
      final response = await _remoteDataSource.setPrimaryResume(resumeId);
      return _envelopeObject(
        response,
        Resume.fromJson,
        fallbackMessage: 'Failed to set primary resume',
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
