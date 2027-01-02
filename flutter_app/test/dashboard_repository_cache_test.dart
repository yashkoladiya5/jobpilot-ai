import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/dashboard_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

/// Scripted data source: counts how many times the wire was hit and can be
/// switched to fail so the stale-cache fallback is exercised.
class FakeDashboardDataSource extends DashboardRemoteDataSource {
  FakeDashboardDataSource() : super(DioClient());

  int calls = 0;
  int totalApplications = 14;
  Object? error;

  @override
  Future<Map<String, dynamic>> getStats() async {
    calls++;
    final pending = error;
    if (pending != null) throw pending;
    return {
      'success': true,
      'message': 'ok',
      'data': {
        'totalApplications': totalApplications,
        'byStatus': <Map<String, dynamic>>[],
        'recentApplications': <Map<String, dynamic>>[],
        'recentActivity': 5,
        'resumeCount': 2,
      },
    };
  }
}

DioException connectionFailure() => DioException.connectionError(
      requestOptions: RequestOptions(path: '/dashboard/stats'),
      reason: 'offline',
    );

void main() {
  late FakeDashboardDataSource dataSource;
  late DashboardRepositoryImpl repository;

  setUp(() {
    dataSource = FakeDashboardDataSource();
    repository = DashboardRepositoryImpl(dataSource);
  });

  test('serves stats from the in-memory cache within the TTL', () async {
    final first = await repository.getStats();
    final second = await repository.getStats();

    expect(first.isRight(), isTrue);
    expect(second.isRight(), isTrue);
    // The second call must not reach the wire.
    expect(dataSource.calls, 1);
    expect(
      second.getOrElse(() => throw StateError('no stats')).totalApplications,
      14,
    );
  });

  test('deduplicates concurrent fetches into a single request', () async {
    final results = await Future.wait([
      repository.getStats(),
      repository.getStats(),
      repository.getStats(),
    ]);

    expect(dataSource.calls, 1);
    for (final result in results) {
      expect(result.isRight(), isTrue);
    }
  });

  test('refreshStats bypasses the cache and returns fresh data', () async {
    await repository.getStats();
    dataSource.totalApplications = 21;

    final refreshed = await repository.refreshStats();

    expect(dataSource.calls, 2);
    expect(
      refreshed.getOrElse(() => throw StateError('no stats')).totalApplications,
      21,
    );
  });

  test('failed refresh falls back to the last good snapshot', () async {
    await repository.getStats();
    dataSource.error = connectionFailure();

    final result = await repository.refreshStats();

    expect(result.isRight(), isTrue);
    expect(
      result.getOrElse(() => throw StateError('no stats')).totalApplications,
      14,
      reason: 'stale cached stats should be served offline',
    );
  });

  test('surfaces a network failure when there is no cached snapshot',
      () async {
    dataSource.error = connectionFailure();

    final result = await repository.getStats();

    expect(
      result,
      isA<Left<Failure, DashboardStats>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Could not reach the server'),
      ),
    );
  });

  test('malformed payloads become a server failure with a clear message',
      () async {
    dataSource.error = const FormatException('bad shape');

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

  test('a malformed refresh keeps serving the last good snapshot', () async {
    await repository.getStats();
    dataSource.error = const FormatException('bad shape');

    final result = await repository.refreshStats();

    expect(result.isRight(), isTrue);
    expect(
      result.getOrElse(() => throw StateError('no stats')).totalApplications,
      14,
    );
  });
}
