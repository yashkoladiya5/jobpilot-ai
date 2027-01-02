import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/dashboard_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

class _FakeSource extends DashboardRemoteDataSource {
  _FakeSource() : super(DioClient());

  Object? error;

  @override
  Future<Map<String, dynamic>> getStats() async {
    final pending = error;
    if (pending != null) throw pending;
    return const {
      'success': true,
      'message': 'ok',
      'data': {
        'totalApplications': 1,
        'byStatus': <Map<String, dynamic>>[],
        'recentApplications': <Map<String, dynamic>>[],
        'recentActivity': 1,
        'resumeCount': 0,
      },
    };
  }
}

void main() {
  late _FakeSource source;
  late DashboardRepositoryImpl repository;

  setUp(() {
    source = _FakeSource();
    repository = DashboardRepositoryImpl(source);
  });

  test('maps ServerException to a server failure instead of rethrowing',
      () async {
    source.error = const ServerException(message: 'Malformed envelope');

    final result = await repository.getStats();

    expect(
      result,
      isA<Left<Failure, DashboardStats>>().having(
        (left) => left.value.userMessage,
        'message',
        'Malformed envelope',
      ),
    );
  });

  test('maps TypeError from a loose payload to invalid stats failure', () async {
    source.error = TypeError();

    final result = await repository.getStats();

    expect(
      result,
      isA<Left<Failure, DashboardStats>>().having(
        (left) => left.value.userMessage,
        'message',
        'Invalid stats response from the server',
      ),
    );
  });

  test('maps unexpected errors to an unknown failure', () async {
    source.error = StateError('boom');

    final result = await repository.getStats();

    expect(
      result,
      isA<Left<Failure, DashboardStats>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Unexpected error'),
      ),
    );
  });

  test('does not swallow Dio errors from the datasource', () async {
    source.error = DioException.badResponse(
      statusCode: 503,
      requestOptions: RequestOptions(path: '/dashboard/stats'),
      response: Response(
        requestOptions: RequestOptions(path: '/dashboard/stats'),
        statusCode: 503,
      ),
    );

    final result = await repository.getStats();

    expect(
      result,
      isA<Left<Failure, DashboardStats>>().having(
        (left) => left.value.isRetryable,
        'retryable',
        isTrue,
      ),
    );
  });
}
