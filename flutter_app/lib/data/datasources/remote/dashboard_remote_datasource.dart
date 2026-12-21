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

  Future<Map<String, dynamic>> getRejectionAnalytics() async =>
      _getMap(ApiConstants.rejectionAnalytics);

  Future<Map<String, dynamic>> getOfferAnalytics() async =>
      _getMap(ApiConstants.offerAnalytics);

  Future<Map<String, dynamic>> getSkillsGapAnalytics() async =>
      _getMap(ApiConstants.skillsGapAnalytics);

  Future<Map<String, dynamic>> getRetentionAnalytics() async =>
      _getMap(ApiConstants.retentionAnalytics);

  /// Loads the full dashboard bundle (stats + pipeline) in one round trip so
  /// the home screen can render a complete first paint instead of flashing
  /// partially-filled cards.
  Future<Map<String, dynamic>> getDashboardBundle() async {
    final results = await Future.wait([
      getStats(),
      getPipelineAnalytics(),
    ]);
    return {
      'stats': results[0],
      'pipeline': results[1],
    };
  }

  /// Fetches an endpoint and normalizes the payload to a JSON map, throwing
  /// a descriptive exception when the backend returns an unexpected shape.
  Future<Map<String, dynamic>> _getMap(String path) async {
    // Avoid a generic cast on the Dio call: a mistyped payload would otherwise
    // throw a TypeError before the repository can map it to a Failure.
    final response = await _dioClient.get(path);
    return asJsonMap(response.data, endpoint: path);
  }
}

/// Additional analytics endpoints used by the insights tabs. Kept here so the
/// repository layer never hand-builds URLs or forgets envelope normalization.
extension DashboardAnalyticsEndpoints on DashboardRemoteDataSource {
  Future<Map<String, dynamic>> getCustomRangeAnalytics({
    required DateTime from,
    required DateTime to,
  }) {
    // The backend validator expects `startDate`/`endDate` (ISO-8601); sending
    // `from`/`to` previously failed validation with a 400 on every call.
    final startIso = Uri.encodeQueryComponent(from.toUtc().toIso8601String());
    final endIso = Uri.encodeQueryComponent(to.toUtc().toIso8601String());
    return _getMap(
      '${ApiConstants.customRangeAnalytics}'
      '?startDate=$startIso&endDate=$endIso',
    );
  }

  Future<Map<String, dynamic>> getProductivityScore() =>
      _getMap(ApiConstants.productivityScore);

  Future<Map<String, dynamic>> getCareerGrowthAnalytics() =>
      _getMap(ApiConstants.careerGrowthAnalytics);

  Future<Map<String, dynamic>> getInterviewAnalytics() =>
      _getMap(ApiConstants.interviewAnalytics);
}
