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
    final response = await _dioClient.post(ApiConstants.login, data: {
      'email': _normalizeEmail(email),
      // Do not trim the password: spaces may be intentional characters.
      'password': password,
    });
    return _asMap(response.data, ApiConstants.login);
  }

  Future<Map<String, dynamic>> register(
      String email, String password, String name) async {
    final response = await _dioClient.post(ApiConstants.register, data: {
      'email': _normalizeEmail(email),
      'password': password,
      'name': name.trim(),
    });
    return _asMap(response.data, ApiConstants.register);
  }

  Future<Map<String, dynamic>> getMe() async {
    final response = await _dioClient.get(ApiConstants.me);
    return _asMap(response.data, ApiConstants.me);
  }

  /// Normalizes the response payload to a JSON map, throwing a descriptive
  /// server exception when the backend returns an unexpected shape.
  Map<String, dynamic> _asMap(Object? data, String endpoint) =>
      asJsonMap(data, endpoint: endpoint);
}

