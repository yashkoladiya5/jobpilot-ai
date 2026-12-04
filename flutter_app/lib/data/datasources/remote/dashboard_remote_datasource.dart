import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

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

  /// Fetches an endpoint and normalizes the payload to a JSON map, throwing
  /// a descriptive exception when the backend returns an unexpected shape.
  Future<Map<String, dynamic>> _getMap(String path) async {
    final response = await _dioClient.get<Map<String, dynamic>>(path);
    final Object? data = response.data;
    if (data is Map<String, dynamic>) return data;
    if (data is Map) return Map<String, dynamic>.from(data);
    throw FormatException(
      'Expected a JSON object from $path but received ${data.runtimeType}',
    );
  }
}
