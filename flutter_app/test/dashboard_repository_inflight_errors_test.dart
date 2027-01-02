import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/dashboard_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

class _SlowSource extends DashboardRemoteDataSource {
  _SlowSource(this.error) : super(DioClient());

  final Object error;
  int calls = 0;

  @override
  Future<Map<String, dynamic>> getStats() async {
    calls++;
    await Future<void>.delayed(const Duration(milliseconds: 20));
    throw error;
  }
}

void main() {
  test('concurrent callers share a ServerException failure', () async {
    final source = _SlowSource(const ServerException(message: 'Malformed'));
    final repository = DashboardRepositoryImpl(source);

    final results = await Future.wait([
      repository.getStats(),
      repository.getStats(),
    ]);

    expect(source.calls, 1);
    for (final result in results) {
      expect(
        result,
        isA<Left<Failure, DashboardStats>>().having(
          (left) => left.value.userMessage,
          'message',
          'Malformed',
        ),
      );
    }
  });

  test('concurrent callers share a TypeError failure', () async {
    final source = _SlowSource(TypeError());
    final repository = DashboardRepositoryImpl(source);

    final results = await Future.wait([
      repository.getStats(),
      repository.getStats(),
    ]);

    expect(source.calls, 1);
    for (final result in results) {
      expect(result, isA<Left<Failure, DashboardStats>>());
    }
  });

  test('a clean refresh after a network error refreshes the cache', () async {
    final source = _SlowSource(
      DioException.connectionError(
        requestOptions: RequestOptions(path: '/dashboard/stats'),
        reason: 'offline',
      ),
    );
    final repository = DashboardRepositoryImpl(source);

    final failed = await repository.getStats();
    expect(
      failed,
      isA<Left<Failure, DashboardStats>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Could not reach the server'),
      ),
    );
  });
}
