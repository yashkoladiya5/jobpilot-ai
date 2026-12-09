import 'dart:developer' as developer;
import 'dart:io' show SocketException;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';

@lazySingleton
class DioClient {
  late final Dio _dio;
  late final FlutterSecureStorage _storage;

  /// Request timeout shared by every client call; surfaced as a constant so
  /// timeouts in error copy stay in sync with actual behaviour.
  static const requestTimeout = Duration(seconds: 30);

  DioClient() {
    _storage = const FlutterSecureStorage();
    _dio = Dio(
      BaseOptions(
        baseUrl: AppConstants.apiBaseUrl,
        connectTimeout: requestTimeout,
        receiveTimeout: requestTimeout,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
      ),
    );
    _setupInterceptors();
  }

  void _setupInterceptors() {
    _dio.interceptors.addAll([
      _AuthInterceptor(_storage),
      _LoggingInterceptor(),
      _ErrorInterceptor(),
      // Ensure requests don't get cached inappropriately
      InterceptorsWrapper(
        onRequest: (options, handler) {
          options.headers['Cache-Control'] =
              'no-cache, no-store, must-revalidate';
          options.headers['Pragma'] = 'no-cache';
          options.headers['Expires'] = '0';
          handler.next(options);
        },
      ),
    ]);
  }

  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
    void Function(int, int)? onReceiveProgress,
  }) {
    return _dio.get<T>(
      path,
      queryParameters: queryParameters,
      options: options,
      cancelToken: cancelToken,
      onReceiveProgress: onReceiveProgress,
    );
  }

  /// Releases the underlying HTTP client, cancelling any pending requests.
  void close({bool force = false}) => _dio.close(force: force);

  Future<Response<T>> post<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) {
    return _dio.post<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
      cancelToken: cancelToken,
    );
  }

  Future<Response<T>> put<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) {
    return _dio.put<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
      cancelToken: cancelToken,
    );
  }

  Future<Response<T>> patch<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) {
    return _dio.patch<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
      cancelToken: cancelToken,
    );
  }

  Future<Response<T>> delete<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) {
    return _dio.delete<T>(
      path,
      data: data,
      queryParameters: queryParameters,
      options: options,
      cancelToken: cancelToken,
    );
  }

  Future<Response<T>> upload<T>(
    String path, {
    required FormData data,
    Options? options,
    CancelToken? cancelToken,
    void Function(int, int)? onSendProgress,
  }) {
    return _dio.post<T>(
      path,
      data: data,
      options: options ?? Options(contentType: 'multipart/form-data'),
      cancelToken: cancelToken,
      onSendProgress: onSendProgress,
    );
  }
}

class _AuthInterceptor extends Interceptor {
  final FlutterSecureStorage _storage;

  _AuthInterceptor(this._storage);

  @override
  void onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await _storage.read(key: AppConstants.authTokenKey);
    if (token != null && token.trim().isNotEmpty) {
      options.headers['Authorization'] = 'Bearer ${token.trim()}';
    }
    handler.next(options);
  }
}

class _LoggingInterceptor extends Interceptor {
  static const _sensitiveKeys = {
    'password',
    'token',
    'authorization',
    'secret',
    'cookie',
    'api_key',
    'apikey',
  };

  /// Redacts obvious credential fields so tokens/passwords never reach logs.
  dynamic _redact(dynamic data) {
    if (data is Map) {
      return data.map(
        (key, value) => MapEntry(
          key,
          _sensitiveKeys.contains(key.toString().toLowerCase())
              ? '••••••'
              : _redact(value),
        ),
      );
    }
    if (data is List) return data.map(_redact).toList();
    return data;
  }

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (kDebugMode) {
      developer.log('[HTTP] --> ${options.method} ${options.path}');
      if (options.data != null) {
        developer.log('[HTTP] Body: ${_redact(options.data)}');
      }
    }
    handler.next(options);
  }

  @override
  void onResponse(Response response, ResponseInterceptorHandler handler) {
    if (kDebugMode) {
      developer.log(
        '[HTTP] <-- ${response.statusCode} ${response.requestOptions.path}',
      );
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (kDebugMode) {
      developer.log('[HTTP] ERROR: ${err.type} - ${err.message}');
    }
    handler.next(err);
  }
}

class _ErrorInterceptor extends Interceptor {
  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    void rejectWith(Object error) {
      handler.reject(
        DioException(requestOptions: err.requestOptions, error: error),
      );
    }

    switch (err.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        rejectWith(
          TimeoutException(
            message:
                'The connection timed out after ${DioClient.requestTimeout.inSeconds} seconds. Please check your network and try again.',
            statusCode: 408,
          ),
        );
      case DioExceptionType.badResponse:
        final statusCode = err.response?.statusCode ?? 0;
        final message =
            extractBackendMessage(err) ?? 'An unexpected error occurred';
        switch (statusCode) {
          case 400:
            rejectWith(
              ValidationException(message: message, statusCode: statusCode),
            );
          case 401:
            rejectWith(AuthException(message: message, statusCode: statusCode));
          case 403:
            rejectWith(
              PermissionException(message: message, statusCode: statusCode),
            );
          case 404:
            rejectWith(
              NotFoundException(message: message, statusCode: statusCode),
            );
          case 409:
            rejectWith(
              ConflictException(message: message, statusCode: statusCode),
            );
          case 422:
            rejectWith(
              ValidationException(message: message, statusCode: statusCode),
            );
          case 429:
            final retryAfter = RateLimitException.parseRetryAfter(
              err.response?.headers.value('retry-after'),
            );
            final waitCopy = retryAfter != null && retryAfter > 0
                ? ' Try again in ${retryAfter}s.'
                : ' Please try again later.';
            rejectWith(
              RateLimitException(
                message: 'Too many requests.$waitCopy',
                statusCode: statusCode,
                retryAfterSeconds: retryAfter,
              ),
            );
          case 500:
          case 502:
          case 503:
          case 504:
            rejectWith(
              ServerException(
                message: message == 'An unexpected error occurred'
                    ? 'The server is having trouble right now. Please try again shortly.'
                    : message,
                statusCode: statusCode,
              ),
            );
          default:
            rejectWith(
              ServerException(message: message, statusCode: statusCode),
            );
        }
      case DioExceptionType.badCertificate:
        rejectWith(
          const NetworkException(
            message: 'The server certificate could not be verified.',
          ),
        );
      case DioExceptionType.cancel:
        handler.next(err);
      case DioExceptionType.unknown:
        if (err.error is SocketException ||
            err.message?.contains('SocketException') == true) {
          rejectWith(
            const NetworkException(
              message: 'No internet connection. Please check your network.',
            ),
          );
        } else {
          rejectWith(
            const NetworkException(
              message: 'Network error occurred. Please try again.',
            ),
          );
        }
      default:
        rejectWith(
          const NetworkException(
            message: 'Network error occurred. Please try again.',
          ),
        );
    }
  }
}

/// Extracts the backend-provided `message` from a Dio error response when the
/// payload is a JSON object, falling back to the first validation error in
/// `errors[]` and finally to a plain-text body, null otherwise.
String? extractBackendMessage(DioException err) {
  final data = err.response?.data;
  if (data is Map) {
    final message = data['message'];
    if (message is String && message.trim().isNotEmpty) {
      return message;
    }
    final errors = data['errors'];
    if (errors is List && errors.isNotEmpty) {
      final first = errors.first;
      if (first is Map && first['message'] is String) {
        return first['message'] as String;
      }
    }
  }
  if (data is String &&
      data.trim().isNotEmpty &&
      !data.trim().startsWith('<')) {
    return data.trim();
  }
  return null;
}
