import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/network/interceptors.dart';

typedef AdapterHandler = Future<ResponseBody> Function(RequestOptions options);

/// Scripted HTTP transport: records every request that reaches the wire and
/// answers with whatever the test handler returns.
class FakeAdapter implements HttpClientAdapter {
  FakeAdapter(this.handler);

  final AdapterHandler handler;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody jsonBody(
  Object payload,
  int statusCode, {
  Map<String, List<String>> headers = const {},
}) =>
    ResponseBody.fromString(
      jsonEncode(payload),
      statusCode,
      headers: {'content-type': ['application/json'], ...headers},
    );

Dio buildDio(FakeAdapter adapter, List<Interceptor> interceptors) {
  final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
  dio.httpClientAdapter = adapter;
  dio.interceptors.addAll(interceptors);
  return dio;
}

void main() {
  group('RequestMetadataInterceptor', () {
    test('stamps a traceable request id and no-cache headers', () async {
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [RequestMetadataInterceptor()]);

      await dio.get<dynamic>('/jobs');

      final request = adapter.requests.single;
      final requestId = request.headers['X-Request-Id'];
      expect(requestId, isA<String>());
      expect(requestId as String, startsWith('jp-'));
      expect(
        request.extra[RequestMetadataInterceptor.requestIdKey],
        requestId,
      );
      expect(
        request.headers['Cache-Control'],
        'no-cache, no-store, must-revalidate',
      );
      expect(request.headers['Pragma'], 'no-cache');
      expect(request.headers['Expires'], '0');
    });

    test('reuses an existing request id from options.extra', () async {
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [RequestMetadataInterceptor()]);

      await dio.get<dynamic>(
        '/jobs',
        options: Options(
          extra: {RequestMetadataInterceptor.requestIdKey: 'fixed-id'},
        ),
      );

      expect(adapter.requests.single.headers['X-Request-Id'], 'fixed-id');
    });
  });

  group('AuthInterceptor', () {
    test('attaches the stored bearer token to protected paths', () async {
      FlutterSecureStorage.setMockInitialValues({
        AppConstants.authTokenKey: 'secret-token',
      });
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [
        AuthInterceptor(const FlutterSecureStorage()),
      ]);

      await dio.get<dynamic>('/jobs');

      expect(
        adapter.requests.single.headers['Authorization'],
        'Bearer secret-token',
      );
    });

    test('skips token injection on auth entry paths', () async {
      FlutterSecureStorage.setMockInitialValues({
        AppConstants.authTokenKey: 'secret-token',
      });
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [
        AuthInterceptor(const FlutterSecureStorage()),
      ]);

      await dio.get<dynamic>('/auth/login');
      await dio.get<dynamic>('/api/v1/auth/register');

      for (final request in adapter.requests) {
        expect(request.headers['Authorization'], isNull);
      }
    });

    test('keeps an explicit Authorization header untouched', () async {
      FlutterSecureStorage.setMockInitialValues({
        AppConstants.authTokenKey: 'secret-token',
      });
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [
        AuthInterceptor(const FlutterSecureStorage()),
      ]);

      await dio.get<dynamic>(
        '/jobs',
        options: Options(headers: {'Authorization': 'Bearer caller-token'}),
      );

      expect(
        adapter.requests.single.headers['Authorization'],
        'Bearer caller-token',
      );
    });

    test('adds no header when no token is stored', () async {
      FlutterSecureStorage.setMockInitialValues({});
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [
        AuthInterceptor(const FlutterSecureStorage()),
      ]);

      await dio.get<dynamic>('/jobs');

      expect(adapter.requests.single.headers['Authorization'], isNull);
    });
  });

  group('ErrorInterceptor', () {
    Future<DioException> failureFor(FakeAdapter adapter) async {
      final dio = buildDio(adapter, [ErrorInterceptor()]);
      try {
        await dio.get<dynamic>('/x');
      } on DioException catch (error) {
        return error;
      }
      fail('expected a DioException');
    }

    test('maps HTTP statuses to typed exceptions with backend messages',
        () async {
      final cases = <int, Matcher>{
        400: isA<ValidationException>(),
        401: isA<AuthException>(),
        403: isA<PermissionException>(),
        404: isA<NotFoundException>(),
        409: isA<ConflictException>(),
        422: isA<ValidationException>(),
        500: isA<ServerException>(),
        503: isA<ServerException>(),
      };

      for (final entry in cases.entries) {
        final adapter = FakeAdapter(
          (_) async => jsonBody({'message': 'backend says no'}, entry.key),
        );
        final error = await failureFor(adapter);
        expect(
          error.error,
          entry.value,
          reason: 'status ${entry.key} mapped incorrectly',
        );
        final mapped = error.error as AppException;
        expect(mapped.message, 'backend says no');
      }
    });

    test('builds a Retry-After aware rate limit message', () async {
      final adapter = FakeAdapter(
        (_) async => jsonBody(
          {'message': 'slow down'},
          429,
          headers: {
            'retry-after': ['30'],
          },
        ),
      );

      final error = await failureFor(adapter);
      final mapped = error.error as RateLimitException;
      expect(mapped.retryAfterSeconds, 30);
      expect(mapped.message, 'Too many requests. Try again in 30s.');
    });

    test('omits the wait copy when no Retry-After is provided', () async {
      final adapter = FakeAdapter((_) async => jsonBody({}, 429));
      final error = await failureFor(adapter);
      final mapped = error.error as RateLimitException;
      expect(mapped.retryAfterSeconds, isNull);
      expect(mapped.message, 'Too many requests. Please try again later.');
    });

    test('maps connection failures to NetworkException', () async {
      final adapter = FakeAdapter(
        (options) async => throw DioException.connectionError(
          requestOptions: options,
          reason: 'offline',
        ),
      );
      final error = await failureFor(adapter);
      expect(error.error, isA<NetworkException>());
      expect(
        (error.error as NetworkException).message,
        'No internet connection. Please check your network.',
      );
    });
  });

  group('RetryInterceptor', () {
    test('retries an idempotent GET after a transient 503', () async {
      var attempts = 0;
      final adapter = FakeAdapter((_) async {
        attempts++;
        if (attempts == 1) return jsonBody({'message': 'unavailable'}, 503);
        return jsonBody({'ok': true}, 200);
      });
      final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
      dio.httpClientAdapter = adapter;
      dio.interceptors.add(RetryInterceptor(dio));

      final response = await dio.get<dynamic>('/jobs');

      expect(response.statusCode, 200);
      expect(attempts, 2);
    });

    test('honors a zero Retry-After on 429 and recovers immediately',
        () async {
      var attempts = 0;
      final adapter = FakeAdapter((_) async {
        attempts++;
        if (attempts == 1) {
          return jsonBody(
            {'message': 'slow'},
            429,
            headers: {
              'retry-after': ['0'],
            },
          );
        }
        return jsonBody({'ok': true}, 200);
      });
      final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
      dio.httpClientAdapter = adapter;
      dio.interceptors.add(RetryInterceptor(dio));

      final response = await dio.get<dynamic>('/jobs');

      expect(response.statusCode, 200);
      expect(attempts, 2);
    });

    test('never replays non-idempotent POST requests', () async {
      var attempts = 0;
      final adapter = FakeAdapter((_) async {
        attempts++;
        return jsonBody({'message': 'unavailable'}, 503);
      });
      final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
      dio.httpClientAdapter = adapter;
      dio.interceptors.add(RetryInterceptor(dio));

      await expectLater(
        dio.post<dynamic>('/jobs'),
        throwsA(isA<DioException>()),
      );
      expect(attempts, 1);
    });

    test('does not retry non-transient client errors', () async {
      var attempts = 0;
      final adapter = FakeAdapter((_) async {
        attempts++;
        return jsonBody({'message': 'missing'}, 404);
      });
      final dio = Dio(BaseOptions(baseUrl: 'http://api.test'));
      dio.httpClientAdapter = adapter;
      dio.interceptors.add(RetryInterceptor(dio));

      await expectLater(
        dio.get<dynamic>('/jobs/missing'),
        throwsA(isA<DioException>()),
      );
      expect(attempts, 1);
    });
  });

  group('extractBackendMessage', () {
    DioException badResponse({dynamic data}) {
      final options = RequestOptions(path: '/x');
      return DioException(
        requestOptions: options,
        response: Response<dynamic>(
          requestOptions: options,
          statusCode: 400,
          data: data,
        ),
        type: DioExceptionType.badResponse,
      );
    }

    test('reads message, error, first validation error, and plain text', () {
      expect(extractBackendMessage(badResponse(data: {'message': '  Hi  '})),
          'Hi');
      expect(extractBackendMessage(badResponse(data: {'error': 'Bad thing'})),
          'Bad thing');
      expect(
        extractBackendMessage(badResponse(data: {
          'errors': [
            {'message': 'first problem'},
          ],
        })),
        'first problem',
      );
      expect(extractBackendMessage(badResponse(data: 'plain failure text')),
          'plain failure text');
    });

    test('returns null for HTML or unrecognized payloads', () {
      expect(extractBackendMessage(badResponse(data: '<html>oops</html>')),
          isNull);
      expect(extractBackendMessage(badResponse(data: {'nope': 1})), isNull);
      expect(extractBackendMessage(badResponse()), isNull);
    });
  });

  group('LoggingInterceptor', () {
    test('redacts credential-bearing keys, including case variants', () {
      final interceptor = LoggingInterceptor();
      final redacted = interceptor.redactForLogging({
        'email': 'user@example.com',
        'password': 'hunter2',
        'accessToken': 'tok_abc123',
        'refreshToken': 'tok_def456',
        'Authorization': 'Bearer secret',
        'X-Api-Key': 'key-123',
        'sessionId': 'sess-1',
        'nested': {'passwordConfirm': 'x', 'city': 'Munich'},
        'list': ['plain', {'token': 'inner'}],
      }) as Map;

      expect(redacted['email'], 'user@example.com');
      expect(redacted['password'], '••••••');
      expect(redacted['accessToken'], '••••••');
      expect(redacted['refreshToken'], '••••••');
      expect(redacted['Authorization'], '••••••');
      expect(redacted['X-Api-Key'], '••••••');
      expect(redacted['sessionId'], '••••••');
      final nested = redacted['nested'] as Map;
      expect(nested['passwordConfirm'], '••••••');
      expect(nested['city'], 'Munich');
      final list = redacted['list'] as List;
      expect(list[0], 'plain');
      expect((list[1] as Map)['token'], '••••••');
    });

    test('truncates oversized strings and passes small values through', () {
      final interceptor = LoggingInterceptor();
      final big = 'x' * 600;
      final redacted = interceptor.redactForLogging({
        'notes': big,
        'exact': 'y' * 500,
        'count': 42,
        'missing': null,
      }) as Map;

      expect(redacted['notes'], '${'x' * 500}…[truncated]');
      expect(redacted['exact'], 'y' * 500);
      expect(redacted['count'], 42);
      expect(redacted['missing'], isNull);
    });

    test('flags sensitive keys for every documented pattern', () {
      final interceptor = LoggingInterceptor();
      for (final key in [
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
      ]) {
        expect(interceptor.isSensitiveKey(key), isTrue, reason: key);
      }
      expect(interceptor.isSensitiveKey('email'), isFalse);
      expect(interceptor.isSensitiveKey('companyName'), isFalse);
      expect(interceptor.isSensitiveKey(null), isFalse);
    });

    test('lets requests, responses and errors flow through unchanged',
        () async {
      final adapter = FakeAdapter((_) async => jsonBody({'ok': true}, 200));
      final dio = buildDio(adapter, [LoggingInterceptor()]);

      final response = await dio.post<dynamic>(
        '/auth/login',
        data: {'email': 'user@example.com', 'password': 'hunter2'},
      );
      expect(response.statusCode, 200);
      expect(response.data, {'ok': true});
      expect(adapter.requests.length, 1);

      // A failing response must still surface as a DioException.
      final failing = FakeAdapter((_) async => jsonBody({'message': 'no'}, 500));
      final failingDio = buildDio(failing, [LoggingInterceptor()]);
      await expectLater(
        failingDio.get<dynamic>('/jobs'),
        throwsA(isA<DioException>()),
      );
    });
  });
}
