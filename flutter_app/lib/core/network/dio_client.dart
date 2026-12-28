import 'dart:io' show Platform;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/network/interceptors.dart';

@lazySingleton
class DioClient {
  late final Dio _dio;
  late final FlutterSecureStorage _storage;

  /// The configured Dio instance. Exposed for tests that assert the base
  /// options and the interceptor wiring without sending real requests.
  @visibleForTesting
  Dio get dio => _dio;

  /// Total budget for sending a request and receiving its response. Kept
  /// public because timeout copy quotes the same value back to the user.
  static const requestTimeout = Duration(seconds: 30);

  /// Handshakes get a shorter budget than the body so a dead network fails
  /// fast instead of blocking the UI for the full request window.
  static const connectTimeout = Duration(seconds: 15);

  DioClient() {
    _storage = const FlutterSecureStorage();
    _dio = Dio(
      BaseOptions(
        baseUrl: AppConstants.apiBaseUrl,
        connectTimeout: connectTimeout,
        sendTimeout: requestTimeout,
        receiveTimeout: requestTimeout,
        headers: {
          ApiHeaders.contentType: 'application/json',
          ApiHeaders.accept: 'application/json',
          ApiHeaders.acceptLanguage: AppConstants.defaultLanguageCode,
          ApiHeaders.clientVersion: ApiHeaders.appVersion,
          ApiHeaders.clientPlatform: _clientPlatform,
        },
      ),
    );
    _setupInterceptors();
  }

  static String get _clientPlatform {
    if (Platform.isAndroid) return 'android';
    if (Platform.isIOS) return 'ios';
    if (Platform.isMacOS) return 'macos';
    if (Platform.isWindows) return 'windows';
    if (Platform.isLinux) return 'linux';
    if (Platform.isFuchsia) return 'fuchsia';
    return 'unknown';
  }

  void _setupInterceptors() {
    _dio.interceptors.addAll([
      RequestMetadataInterceptor(),
      AuthInterceptor(_storage),
      RetryInterceptor(_dio),
      LoggingInterceptor(),
      ErrorInterceptor(),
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

