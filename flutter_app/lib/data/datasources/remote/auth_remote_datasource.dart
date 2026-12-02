import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

@lazySingleton
class AuthRemoteDataSource {
  final DioClient _dioClient;
  AuthRemoteDataSource(this._dioClient);

  Future<Map<String, dynamic>> login(String email, String password) async {
    final response = await _dioClient.post(ApiConstants.login, data: {
      'email': email.trim().toLowerCase(),
      'password': password,
    });
    return _asMap(response.data);
  }

  Future<Map<String, dynamic>> register(
      String email, String password, String name) async {
    final response = await _dioClient.post(ApiConstants.register, data: {
      'email': email.trim().toLowerCase(),
      'password': password,
      'name': name.trim(),
    });
    return _asMap(response.data);
  }

  Future<Map<String, dynamic>> getMe() async {
    final response = await _dioClient.get(ApiConstants.me);
    return _asMap(response.data);
  }

  /// Normalizes the response payload to a JSON map, throwing a descriptive
  /// server exception when the backend returns an unexpected shape.
  Map<String, dynamic> _asMap(Object? data) {
    if (data is Map<String, dynamic>) return data;
    throw const _MalformedResponseException();
  }
}

class _MalformedResponseException implements Exception {
  const _MalformedResponseException();

  @override
  String toString() => 'Authentication response was not a JSON object';
}
