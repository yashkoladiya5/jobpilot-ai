import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

@lazySingleton
class DashboardRemoteDataSource {
  final DioClient _dioClient;
  DashboardRemoteDataSource(this._dioClient);

  Future<Map<String, dynamic>> getStats() async =>
      _getMap(ApiConstants.dashboardStats);

  Future<Map<String, dynamic>> getPipelineAnalytics() async =>
      _getMap(ApiConstants.pipelineAnalytics);

  Future<Map<String, dynamic>> getTimelineData() async =>
      _getMap(ApiConstants.timelineAnalytics);

  Future<Map<String, dynamic>> getWeeklyActivity() async =>
      _getMap(ApiConstants.weeklyActivity);

  Future<Map<String, dynamic>> getHealthScorecard() async =>
      _getMap(ApiConstants.healthScorecard);

  Future<Map<String, dynamic>> getConversionFunnel() async =>
      _getMap(ApiConstants.conversionFunnel);

  /// Fetches an endpoint and normalizes the payload to a JSON map, throwing
  /// a descriptive exception when the backend returns an unexpected shape.
  Future<Map<String, dynamic>> _getMap(String path) async {
    // Avoid a generic cast on the Dio call: a mistyped payload would otherwise
    // throw a TypeError before the repository can map it to a Failure.
    final response = await _dioClient.get(path);
    return asJsonMap(response.data, endpoint: path);
  }
}
