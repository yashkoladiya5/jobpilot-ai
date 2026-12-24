import 'package:dio/dio.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';

/// One captured request issued through a [FakeDioClient].
typedef RecordedRequest = ({String method, String path, Object? data});

/// Captures every request a remote data source issues without touching the
/// network, and returns a configurable response body.
class FakeDioClient extends DioClient {
  FakeDioClient([
    this.response = const {
      'success': true,
      'message': 'ok',
      'data': <String, dynamic>{},
    },
  ]);

  Object? response;
  final List<RecordedRequest> requests = [];

  Response<T> _respond<T>(String path) => Response<T>(
        requestOptions: RequestOptions(path: path),
        statusCode: 200,
        data: response as T,
      );

  @override
  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
    void Function(int, int)? onReceiveProgress,
  }) async {
    requests.add((method: 'GET', path: path, data: queryParameters));
    return _respond<T>(path);
  }

  @override
  Future<Response<T>> post<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) async {
    requests.add((method: 'POST', path: path, data: data));
    return _respond<T>(path);
  }

  @override
  Future<Response<T>> put<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) async {
    requests.add((method: 'PUT', path: path, data: data));
    return _respond<T>(path);
  }

  @override
  Future<Response<T>> patch<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) async {
    requests.add((method: 'PATCH', path: path, data: data));
    return _respond<T>(path);
  }

  @override
  Future<Response<T>> delete<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) async {
    requests.add((method: 'DELETE', path: path, data: data));
    return _respond<T>(path);
  }

  @override
  Future<Response<T>> upload<T>(
    String path, {
    required FormData data,
    Options? options,
    CancelToken? cancelToken,
    void Function(int, int)? onSendProgress,
  }) async {
    requests.add((method: 'UPLOAD', path: path, data: data));
    return _respond<T>(path);
  }
}
