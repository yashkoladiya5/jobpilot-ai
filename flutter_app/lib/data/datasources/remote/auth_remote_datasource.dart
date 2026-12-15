import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/response_parser.dart';

@lazySingleton
class AuthRemoteDataSource {
  final DioClient _dioClient;
  AuthRemoteDataSource(this._dioClient);

  /// Normalizes email the same way on every auth call so login, registration
  /// and profile lookups all key off the same value.
  String _normalizeEmail(String email) => email.trim().toLowerCase();

  Future<Map<String, dynamic>> login(String email, String password) async {
    return _postMap(ApiConstants.login, {
      'email': _normalizeEmail(email),
      // Do not trim the password: spaces may be intentional characters.
      'password': password,
    });
  }

  Future<Map<String, dynamic>> register(
      String email, String password, String name) async {
    return _postMap(ApiConstants.register, {
      'email': _normalizeEmail(email),
      'password': password,
      'name': name.trim(),
    });
  }

  Future<Map<String, dynamic>> getMe() async {
    final response = await _dioClient.get(ApiConstants.me);
    return _asMap(response.data, ApiConstants.me);
  }

  /// Posts [payload] and normalizes the envelope, so every auth mutation
  /// shares one error surface.
  Future<Map<String, dynamic>> _postMap(
    String endpoint,
    Map<String, dynamic> payload,
  ) async {
    final response = await _dioClient.post(endpoint, data: payload);
    return _asMap(response.data, endpoint);
  }

  /// Normalizes the response payload to a JSON map, throwing a descriptive
  /// server exception when the backend returns an unexpected shape.
  Map<String, dynamic> _asMap(Object? data, String endpoint) =>
      asJsonMap(data, endpoint: endpoint);
}

