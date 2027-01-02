import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/dashboard_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/dashboard_stats.dart';

class _FallbackSource extends DashboardRemoteDataSource {
  _FallbackSource() : super(DioClient());

  Object? error;
  int totalApplications = 9;

  @override
  Future<Map<String, dynamic>> getStats() async {
    final pending = error;
    if (pending != null) throw pending;
    return {
      'success': true,
      'message': 'ok',
      'data': {
        'totalApplications': totalApplications,
        'byStatus': <Map<String, dynamic>>[],
        'recentApplications': <Map<String, dynamic>>[],
        'recentActivity': 3,
        'resumeCount': 1,
      },
    };
  }
}

void main() {
  late _FallbackSource source;
  late DashboardRepositoryImpl repository;

  setUp(() {
    source = _FallbackSource();
    repository = DashboardRepositoryImpl(source);
  });

  test('serves cached stats when a refresh hits a ServerException', () async {
    await repository.getStats();
    source.error = const ServerException(message: 'Flaky gateway');

    final result = await repository.refreshStats();

    expect(result.isRight(), isTrue);
    expect(
      result.getOrElse(() => throw StateError('no stats')).totalApplications,
      9,
    );
  });

  test('serves cached stats when a refresh throws TypeError', () async {
    await repository.getStats();
    source.error = TypeError();

    final result = await repository.refreshStats();

    expect(result.isRight(), isTrue);
    expect(
      result.getOrElse(() => throw StateError('no stats')).totalApplications,
      9,
    );
  });

  test('unknown failures do not silently return stale stats', () async {
    await repository.getStats();
    source.error = StateError('bug');

    final result = await repository.refreshStats();

    expect(result, isA<Left<Failure, DashboardStats>>());
  });

  test('in-flight slot clears after a ServerException so retry hits the wire',
      () async {
    source.error = const ServerException(message: 'Malformed envelope');
    final first = await repository.getStats();
    expect(first.isLeft(), isTrue);

    source.error = null;
    source.totalApplications = 12;
    final retry = await repository.refreshStats();
    expect(
      retry.getOrElse(() => throw StateError('no stats')).totalApplications,
      12,
    );
  });
}
