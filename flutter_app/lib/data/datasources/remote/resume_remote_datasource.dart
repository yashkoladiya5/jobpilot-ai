import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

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

  Future<Map<String, dynamic>> uploadResume(String filePath) async {
    // Send only the base name so server-side storage does not inherit the
    // device's absolute path or platform-specific separators.
    final fileName = filePath.split(RegExp(r'[/\\]')).last;
    final formData = FormData.fromMap({
      'resume': await MultipartFile.fromFile(
        filePath,
        filename: fileName,
        contentType: _contentTypeFor(filePath),
      ),
    });
    final response = await _dioClient.upload(
      ApiConstants.uploadResume,
      data: formData,
    );
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getResumes() async {
    final response = await _dioClient.get(ApiConstants.resumes);
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> setPrimaryResume(String id) async {
    final response =
        await _dioClient.patch(ApiConstants.resumeSetPrimary(id.trim()));
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> deleteResume(String id) async {
    final response = await _dioClient.delete(ApiConstants.resumeDetail(id.trim()));
    final data = response.data;
    if (data == null || (data is String && data.trim().isEmpty)) {
      return const {'success': true};
    }
    return _envelopeData(data);
  }
}

/// Validates that the response body is a JSON object before handing it to the
/// repository, replacing an uncaught cast error with a catchable
/// [FormatException] when the payload is malformed or empty.
Map<String, dynamic> _envelopeData(dynamic data) {
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  throw const FormatException(
    'Expected a JSON object response from the server',
  );
}
