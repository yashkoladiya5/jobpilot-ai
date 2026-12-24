import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/auth_remote_datasource.dart';

/// Captures the exact request a data source issues without leaving the test.
class FakeDioClient extends DioClient {
  FakeDioClient(this.response);

  Object? response;
  final List<({String path, Object? data})> posts = [];
  final List<String> gets = [];

  @override
  Future<Response<T>> post<T>(
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
  }) async {
    posts.add((path: path, data: data));
    return Response<T>(
      requestOptions: RequestOptions(path: path),
      statusCode: 200,
      data: response as T,
    );
  }

  @override
  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    Options? options,
    CancelToken? cancelToken,
    void Function(int, int)? onReceiveProgress,
  }) async {
    gets.add(path);
    return Response<T>(
      requestOptions: RequestOptions(path: path),
      statusCode: 200,
      data: response as T,
    );
  }
}

const envelope = <String, dynamic>{
  'success': true,
  'message': 'ok',
  'data': <String, dynamic>{},
};

void main() {
  test('login normalizes the email and preserves the password verbatim',
      () async {
    final client = FakeDioClient(envelope);
    final dataSource = AuthRemoteDataSource(client);

    await dataSource.login('  Alex@Example.COM  ', '  pass word  ');

    final request = client.posts.single;
    expect(request.path, ApiConstants.login);
    final payload = request.data as Map<String, dynamic>;
    expect(payload['email'], 'alex@example.com');
    // Spaces inside a password are significant; it must not be trimmed.
    expect(payload['password'], '  pass word  ');
  });

  test('register normalizes email and trims the display name', () async {
    final client = FakeDioClient(envelope);
    final dataSource = AuthRemoteDataSource(client);

    await dataSource.register('  Bob@Example.com ', 'secret', '  Bob Builder  ');

    final request = client.posts.single;
    expect(request.path, ApiConstants.register);
    final payload = request.data as Map<String, dynamic>;
    expect(payload['email'], 'bob@example.com');
    expect(payload['name'], 'Bob Builder');
    expect(payload['password'], 'secret');
  });

  test('getMe uses the me endpoint and returns the envelope map', () async {
    final client = FakeDioClient(envelope);
    final dataSource = AuthRemoteDataSource(client);

    final result = await dataSource.getMe();

    expect(client.gets.single, ApiConstants.me);
    expect(result['success'], true);
  });

  test('a non-object payload becomes a FormatException naming the endpoint',
      () async {
    final client = FakeDioClient('not a map');
    final dataSource = AuthRemoteDataSource(client);

    await expectLater(
      dataSource.getMe(),
      throwsA(
        isA<FormatException>().having(
          (error) => error.message,
          'message',
          contains(ApiConstants.me),
        ),
      ),
    );
  });
}
