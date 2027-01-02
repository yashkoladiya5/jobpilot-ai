import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

@lazySingleton
class JobRemoteDataSource {
  final DioClient _dioClient;
  JobRemoteDataSource(this._dioClient);

  Future<Map<String, dynamic>> getJobs({int page = 1, int limit = 20}) async {
    // Clamp before building the URL so callers cannot request page 0 or an
    // unbounded page size even if they bypass the repository.
    final safePage = AppConstants.clampPage(page);
    final safeLimit = AppConstants.clampPageSize(limit);
    final response = await _dioClient.get(
      ApiConstants.jobsPaged(page: safePage, limit: safeLimit),
    );
    return asJsonMap(response.data, endpoint: ApiConstants.jobs);
  }

  String _requireJobId(String id) {
    final trimmed = id.trim();
    if (trimmed.isEmpty) {
      throw const ValidationException(message: 'Job id is required');
    }
    return trimmed;
  }

  Future<Map<String, dynamic>> getJobById(String id) async {
    final trimmed = _requireJobId(id);
    final response =
        await _dioClient.get(ApiConstants.jobDetail(trimmed));
    return asJsonMap(response.data, endpoint: ApiConstants.jobs);
  }

  Future<Map<String, dynamic>> createJob(Map<String, dynamic> data) async {
    final response = await _dioClient.post(ApiConstants.jobs, data: data);
    return asJsonMap(response.data, endpoint: ApiConstants.jobs);
  }

  Future<Map<String, dynamic>> updateJob(
      String id, Map<String, dynamic> data) async {
    final trimmed = _requireJobId(id);
    final response =
        await _dioClient.put(ApiConstants.jobDetail(trimmed), data: data);
    return asJsonMap(response.data, endpoint: ApiConstants.jobs);
  }

  Future<Map<String, dynamic>> deleteJob(String id) async {
    final trimmed = _requireJobId(id);
    final response = await _dioClient.delete(ApiConstants.jobDetail(trimmed));
    return asJsonMapOrEmptySuccess(response.data, endpoint: ApiConstants.jobs);
  }

  Future<Map<String, dynamic>> getJobsAnalytics() async {
    final response = await _dioClient.get(ApiConstants.jobsAnalytics);
    return asJsonMap(response.data, endpoint: ApiConstants.jobsAnalytics);
  }

  Future<Map<String, dynamic>> searchJobs(
    String query, {
    int page = 1,
    int limit = 20,
  }) async {
    final trimmed = query.trim();
    // A blank query is not a search; avoid round-tripping an empty filter that
    // the backend would treat as "match everything".
    if (trimmed.isEmpty) {
      return getJobs(page: page, limit: limit);
    }
    final response = await _dioClient.get(
      ApiConstants.jobsSearch(
        trimmed,
        page: AppConstants.clampPage(page),
        limit: AppConstants.clampPageSize(limit),
      ),
    );
    return asJsonMap(response.data, endpoint: ApiConstants.jobs);
  }
}


