import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

@lazySingleton
class JobRemoteDataSource {
  final DioClient _dioClient;
  JobRemoteDataSource(this._dioClient);

  Future<Map<String, dynamic>> getJobs() async {
    final response = await _dioClient.get(ApiConstants.jobs);
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> getJobById(String id) async {
    final response = await _dioClient.get(ApiConstants.jobDetail(id.trim()));
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> createJob(Map<String, dynamic> data) async {
    final response = await _dioClient.post(ApiConstants.jobs, data: data);
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> updateJob(
      String id, Map<String, dynamic> data) async {
    final response =
        await _dioClient.put(ApiConstants.jobDetail(id.trim()), data: data);
    return asJsonMap(response.data);
  }

  Future<Map<String, dynamic>> deleteJob(String id) async {
    final response = await _dioClient.delete(ApiConstants.jobDetail(id.trim()));
    return asJsonMapOrEmptySuccess(response.data);
  }

  Future<Map<String, dynamic>> getJobsAnalytics() async {
    final response = await _dioClient.get(ApiConstants.jobsAnalytics);
    return asJsonMap(response.data, endpoint: ApiConstants.jobsAnalytics);
  }

  Future<Map<String, dynamic>> searchJobs(String query) async {
    final response = await _dioClient.get(
      ApiConstants.jobs,
      queryParameters: {'search': query.trim()},
    );
    return asJsonMap(response.data);
  }
}


