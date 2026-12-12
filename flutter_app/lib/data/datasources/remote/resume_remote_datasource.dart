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
DioMediaType? _contentTypeFor(String filePath) {
  final extension = filePath.toLowerCase().split('.').last;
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
      // Send only the base name so server-side storage does not inherit the
      // device's absolute path or platform-specific separators.
      filename: filePath.split(RegExp(r'[/\\]')).last,
      contentType: contentType,
    );
    if (file.length > AppConstants.maxResumeFileSizeBytes) {
      throw const ValidationException(
        message: 'That file is larger than 10 MB',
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
    final response =
        await _dioClient.patch(ApiConstants.resumeSetPrimary(trimmed));
    return asJsonMap(response.data, endpoint: ApiConstants.resumes);
  }

  Future<Map<String, dynamic>> deleteResume(String id) async {
    final trimmed = id.trim();
    final response = await _dioClient.delete(ApiConstants.resumeDetail(trimmed));
    return asJsonMapOrEmptySuccess(response.data, endpoint: ApiConstants.resumes);
  }

  /// True when the file extension is one the backend accepts, letting the UI
  /// disable the picker before the user chooses an unsupported file.
  static bool isSupportedPath(String filePath) =>
      _contentTypeFor(filePath) != null;
}

