import 'dart:developer' as developer;
import 'dart:io' show Platform, SocketException;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';

@lazySingleton
class DioClient {
  late final Dio _dio;
  late final FlutterSecureStorage _storage;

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
      _RequestMetadataInterceptor(),
      _AuthInterceptor(_storage),
      _RetryInterceptor(_dio),
      _LoggingInterceptor(),
      _ErrorInterceptor(),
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

/// Stamps every attempt with a traceable request id and disables response
/// caching so list/detail screens always read fresh server state.
class _RequestMetadataInterceptor extends Interceptor {
  static const _requestIdHeader = 'X-Request-Id';
  static const requestIdKey = 'requestId';
  static int _sequence = 0;

  String _nextRequestId() {
    _sequence = (_sequence + 1) % 1000000;
    final stamp = DateTime.now().microsecondsSinceEpoch.toRadixString(36);
    return 'jp-$stamp-${_sequence.toRadixString(36)}';
  }

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final existing = options.extra[requestIdKey];
    final requestId = existing is String && existing.isNotEmpty
        ? existing
        : _nextRequestId();
    options.extra[requestIdKey] = requestId;
    options.headers.putIfAbsent(_requestIdHeader, () => requestId);
    options.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    options.headers['Pragma'] = 'no-cache';
    options.headers['Expires'] = '0';
    handler.next(options);
  }
}

class _AuthInterceptor extends Interceptor {
  static const _authorization = 'Authorization';

  /// Endpoints that establish or repair a session must never carry the current
  /// (possibly expired) token, otherwise a refresh can recurse on itself.
  static const _tokenFreePaths = {
    '/auth/login',
    '/auth/register',
    '/auth/refresh',
    '/auth/forgot-password',
    '/auth/reset-password',
  };

  final FlutterSecureStorage _storage;

  _AuthInterceptor(this._storage);

  bool _hasAuthorization(Map<String, dynamic> headers) => headers.keys.any(
        (key) => key.toLowerCase() == _authorization.toLowerCase(),
      );

  bool _isTokenFree(String path) {
    final normalized =
        (Uri.tryParse(path)?.path ?? path).toLowerCase();
    return _tokenFreePaths.any(
      (candidate) =>
          normalized == candidate || normalized.endsWith(candidate),
    );
  }

  @override
  void onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    if (_isTokenFree(options.path) ||
        _hasAuthorization(options.headers)) {
      handler.next(options);
      return;
    }
    final token = await _storage.read(key: AppConstants.authTokenKey);
    final trimmed = token?.trim();
    if (trimmed != null && trimmed.isNotEmpty) {
      options.headers[_authorization] = 'Bearer $trimmed';
    }
    handler.next(options);
  }
}

/// Retries idempotent GETs with capped exponential backoff. Non-GET requests
/// and 4xx responses other than 429 fail immediately so writes are never
/// replayed by accident.
class _RetryInterceptor extends Interceptor {
  _RetryInterceptor(this._dio);

  final Dio _dio;

  static const _attemptKey = 'retryAttempt';
  static const _maxRetryAfter = Duration(seconds: 10);

  bool _isRetryable(DioException err) {
    if (err.requestOptions.method.toUpperCase() != 'GET') return false;
    if (err.requestOptions.cancelToken?.isCancelled ?? false) return false;
    switch (err.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.connectionError:
        return true;
      case DioExceptionType.badResponse:
        final status = err.response?.statusCode;
        return status == 429 ||
            status == 502 ||
            status == 503 ||
            status == 504;
      case DioExceptionType.unknown:
        return err.error is SocketException ||
            err.message?.contains('SocketException') == true;
      case DioExceptionType.cancel:
      case DioExceptionType.badCertificate:
        return false;
    }
  }

  Duration _delayFor(DioException err, int attempt) {
    if (err.response?.statusCode == 429) {
      final retryAfter = RateLimitException.parseRetryAfter(
        err.response?.headers.value('retry-after'),
      );
      if (retryAfter != null) {
        final seconds = retryAfter > _maxRetryAfter.inSeconds
            ? _maxRetryAfter.inSeconds
            : retryAfter;
        return Duration(seconds: seconds);
      }
    }
    final backoff = AppRetryConstants.initialBackoff * (1 << attempt);
    return backoff > AppRetryConstants.maxBackoff
        ? AppRetryConstants.maxBackoff
        : backoff;
  }

  @override
  Future<void> onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final attempt = err.requestOptions.extra[_attemptKey] is int
        ? err.requestOptions.extra[_attemptKey] as int
        : 0;
    if (attempt >= AppRetryConstants.maxRetries || !_isRetryable(err)) {
      handler.next(err);
      return;
    }
    await Future<void>.delayed(_delayFor(err, attempt));
    if (err.requestOptions.cancelToken?.isCancelled ?? false) {
      handler.next(err);
      return;
    }
    try {
      final options = err.requestOptions;
      options.extra[_attemptKey] = attempt + 1;
      final response = await _dio.fetch<dynamic>(options);
      handler.resolve(response);
    } on DioException catch (retryError) {
      handler.next(retryError);
    }
  }
}

class _LoggingInterceptor extends Interceptor {
  /// Substrings that mark a field as credential-bearing. Matching on
  /// substrings also covers variants like `access_token`, `refreshToken`,
  /// `x-api-key`, and `passwordConfirmation` that exact matching missed.
  static const _sensitivePatterns = [
    'password',
    'passwd',
    'pwd',
    'token',
    'authorization',
    'secret',
    'cookie',
    'api_key',
    'apikey',
    'api-key',
    'credential',
    'session',
  ];

  static const _maxLoggedStringLength = 500;

  bool _isSensitiveKey(Object? key) {
    final normalized = key.toString().toLowerCase();
    return _sensitivePatterns.any(normalized.contains);
  }

  /// Redacts credential fields and truncates oversized strings so tokens,
  /// passwords, and large bodies never reach logs.
  dynamic _redact(dynamic data) {
    if (data is Map) {
      return data.map(
        (key, value) => MapEntry(
          key,
          _isSensitiveKey(key) ? '••••••' : _redact(value),
        ),
      );
    }
    if (data is List) return data.map(_redact).toList();
    if (data is String && data.length > _maxLoggedStringLength) {
      return '${data.substring(0, _maxLoggedStringLength)}…[truncated]';
    }
    return data;
  }

  String _requestId(RequestOptions options) {
    final value = options.extra[_RequestMetadataInterceptor.requestIdKey];
    return value is String && value.isNotEmpty ? value : '-';
  }

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    if (kDebugMode) {
      developer.log(
        '[HTTP] --> ${options.method} ${options.path} '
        '(${_requestId(options)})',
      );
      if (options.queryParameters.isNotEmpty) {
        developer.log('[HTTP] Query: ${_redact(options.queryParameters)}');
      }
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
        '[HTTP] <-- ${response.statusCode} ${response.requestOptions.path} '
        '(${_requestId(response.requestOptions)})',
      );
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    if (kDebugMode) {
      developer.log(
        '[HTTP] ERROR: ${err.type} - ${err.message} '
        '(${_requestId(err.requestOptions)})',
      );
    }
    handler.next(err);
  }
}

class _ErrorInterceptor extends Interceptor {
  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    void rejectWith(Object error) {
      handler.reject(err.copyWith(error: error));
    }

    switch (err.type) {
      case DioExceptionType.connectionTimeout:
        rejectWith(
          TimeoutException(
            message:
                'The connection timed out after ${DioClient.connectTimeout.inSeconds} seconds. Please check your network and try again.',
            statusCode: 408,
          ),
        );
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
        rejectWith(
          TimeoutException(
            message:
                'The request timed out after ${DioClient.requestTimeout.inSeconds} seconds. Please check your network and try again.',
            statusCode: 408,
          ),
        );
      case DioExceptionType.badResponse:
        final statusCode = err.response?.statusCode ?? 0;
        final backendMessage = extractBackendMessage(err);
        final message = backendMessage ?? 'An unexpected error occurred';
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
                message: backendMessage ??
                    'The server is having trouble right now. Please try again shortly.',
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
      case DioExceptionType.connectionError:
        rejectWith(
          const NetworkException(
            message: 'No internet connection. Please check your network.',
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
    }
  }
}

/// Extracts the backend-provided `message` from a Dio error response when the
/// payload is a JSON object, falling back to `error`, the first validation
/// error in `errors[]`, and finally to a plain-text body, null otherwise.
String? extractBackendMessage(DioException err) {
  final data = err.response?.data;
  if (data is Map) {
    final message = data['message'];
    if (message is String && message.trim().isNotEmpty) {
      return message.trim();
    }
    final error = data['error'];
    if (error is String && error.trim().isNotEmpty) {
      return error.trim();
    }
    final errors = data['errors'];
    if (errors is List && errors.isNotEmpty) {
      final first = errors.first;
      if (first is Map && first['message'] is String) {
        final firstMessage = (first['message'] as String).trim();
        if (firstMessage.isNotEmpty) return firstMessage;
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
