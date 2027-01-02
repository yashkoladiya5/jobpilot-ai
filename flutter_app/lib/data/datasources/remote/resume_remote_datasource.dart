import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

/// Maps a resume file-path extension to the MIME type expected by the backend
/// whitelist (`application/pdf`, `application/msword`,
/// `application/vnd.openxmlformats-officedocument.wordprocessingml.document`,
/// `text/plain`). Returns null for unsupported extensions so dio falls back to
/// `application/octet-stream`, which the backend correctly rejects.
/// Extracts the lower-cased extension of the final path segment, ignoring
/// hidden dotfiles such as `.pdf` that have no real base name.
String _extensionOfPath(String filePath) {
  final baseName = filePath.split(RegExp(r'[/\\]')).last;
  final dot = baseName.lastIndexOf('.');
  if (dot <= 0 || dot == baseName.length - 1) return '';
  return baseName.substring(dot + 1).toLowerCase();
}

/// Strips directory components and control characters from an upload name so
/// the server never receives a device path or header-injection bytes.
String sanitizeUploadName(String filePath) {
  final baseName = filePath
      .split(RegExp(r'[/\\]'))
      .last
      // Strip C0 and C1 control bytes: the backend rejects file names that
      // contain either range, so sanitizing only C0 still failed uploads.
      .replaceAll(RegExp(r'[\u0000-\u001f\u007f-\u009f]'), '')
      .trim();
  return baseName.isEmpty ? 'resume' : baseName;
}

DioMediaType? _contentTypeFor(String filePath) {
  final extension = _extensionOfPath(filePath);
  switch (extension) {
    case 'pdf':
      return DioMediaType('application', 'pdf');
    case 'doc':
      return DioMediaType('application', 'msword');
    case 'docx':
      return DioMediaType(
        'application',
        'vnd.openxmlformats-officedocument.wordprocessingml.document',
      );
    case 'txt':
      return DioMediaType('text', 'plain');
    default:
      return null;
  }
}

@lazySingleton
class ResumeRemoteDataSource {
  final DioClient _dioClient;
  ResumeRemoteDataSource(this._dioClient);

  /// Builds the multipart body for a resume upload, refusing files that are
  /// too large or of an unsupported type before any bytes leave the device.
  Future<FormData> _buildUpload(String filePath) async {
    final contentType = _contentTypeFor(filePath);
    if (contentType == null) {
      throw const ValidationException(
        message: 'Only PDF, DOC, DOCX, and TXT files are supported',
      );
    }
    final file = await MultipartFile.fromFile(
      filePath,
      // Send only the sanitized base name so server-side storage does not
      // inherit the device's absolute path or platform-specific separators.
      filename: sanitizeUploadName(filePath),
      contentType: contentType,
    );
    if (file.length > AppConstants.maxResumeFileSizeBytes) {
      throw const ValidationException(
        // Derive the copy from the same constant that gates the upload so the
        // two can never report different limits.
        message:
            'That file is larger than ${AppConstants.maxResumeFileSizeMb} MB',
      );
    }
    return FormData.fromMap({'resume': file});
  }

  Future<Map<String, dynamic>> uploadResume(String filePath) async {
    final formData = await _buildUpload(filePath);
    final response = await _dioClient.upload(
      ApiConstants.uploadResume,
      data: formData,
    );
    return asJsonMap(response.data, endpoint: ApiConstants.uploadResume);
  }

  Future<Map<String, dynamic>> getResumes() async {
    final response = await _dioClient.get(ApiConstants.resumes);
    return asJsonMap(response.data, endpoint: ApiConstants.resumes);
  }

  Future<Map<String, dynamic>> setPrimaryResume(String id) async {
    final trimmed = id.trim();
    if (trimmed.isEmpty) {
      throw const ValidationException(message: 'Resume id is required');
    }
    final response =
        await _dioClient.patch(ApiConstants.resumeSetPrimary(trimmed));
    return asJsonMap(response.data, endpoint: ApiConstants.resumes);
  }

  Future<Map<String, dynamic>> deleteResume(String id) async {
    final trimmed = id.trim();
    if (trimmed.isEmpty) {
      throw const ValidationException(message: 'Resume id is required');
    }
    final response = await _dioClient.delete(ApiConstants.resumeDetail(trimmed));
    return asJsonMapOrEmptySuccess(response.data, endpoint: ApiConstants.resumes);
  }

  /// True when the file extension is one the backend accepts, letting the UI
  /// disable the picker before the user chooses an unsupported file.
  static bool isSupportedPath(String filePath) =>
      _contentTypeFor(filePath) != null;
}

