import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

@lazySingleton
class JobRemoteDataSource {
  final DioClient _dioClient;
  JobRemoteDataSource(this._dioClient);

  Future<Map<String, dynamic>> getJobs() async {
    final response = await _dioClient.get(ApiConstants.jobs);
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> getJobById(String id) async {
    final response = await _dioClient.get(ApiConstants.jobDetail(id.trim()));
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> createJob(Map<String, dynamic> data) async {
    final response = await _dioClient.post(ApiConstants.jobs, data: data);
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> updateJob(
      String id, Map<String, dynamic> data) async {
    final response =
        await _dioClient.put(ApiConstants.jobDetail(id.trim()), data: data);
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> deleteJob(String id) async {
    final response = await _dioClient.delete(ApiConstants.jobDetail(id.trim()));
    return _envelopeDataOrEmpty(response.data);
  }

  Future<Map<String, dynamic>> getJobsAnalytics() async {
    final response = await _dioClient
        .get('${AppConstants.apiBaseUrl}/jobs/analytics/summary');
    return _envelopeData(response.data);
  }

  Future<Map<String, dynamic>> searchJobs(String query) async {
    final response = await _dioClient.get(
      ApiConstants.jobs,
      queryParameters: {'search': query.trim()},
    );
    return _envelopeData(response.data);
  }
}

/// Accepts a 204-style empty body from DELETE endpoints as a success rather
/// than treating it as a malformed response.
Map<String, dynamic> _envelopeDataOrEmpty(dynamic data) {
  if (data == null || (data is String && data.trim().isEmpty)) {
    return const {'success': true};
  }
  return _envelopeData(data);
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
