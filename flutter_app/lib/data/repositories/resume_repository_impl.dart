import 'dart:io';

import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';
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

  Future<Either<Failure, List<Resume>>>? _inFlightResumes;

  @override
  Future<Either<Failure, List<Resume>>> getResumes() {
    // The vault screen and AI pickers often mount together; share one call.
    final inFlight = _inFlightResumes;
    if (inFlight != null) return inFlight;
    final request = _fetchResumes();
    _inFlightResumes = request;
    return request.whenComplete(() {
      if (identical(_inFlightResumes, request)) _inFlightResumes = null;
    });
  }

  Future<Either<Failure, List<Resume>>> _fetchResumes() {
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.getResumes();
      return wrapEnvelopeList(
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
    final name = path.split(RegExp(r'[/\\]')).last;
    final dot = name.lastIndexOf('.');
    final extension = dot > 0 ? name.substring(dot + 1).toLowerCase() : '';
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.uploadResume(path);
      return wrapEnvelopeObject(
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.deleteResume(resumeId);
      return wrapEnvelopeVoid(response, 'Failed to delete resume');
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
    return guardRepositoryCall(() async {
      final response = await _remoteDataSource.setPrimaryResume(resumeId);
      return wrapEnvelopeObject(
        response,
        Resume.fromJson,
        fallbackMessage: 'Failed to set primary resume',
      );
    });
  }
}
