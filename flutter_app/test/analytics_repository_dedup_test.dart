import 'dart:async';

import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/core/network/dio_client.dart';
import 'package:jobpilot_ai/data/datasources/remote/dashboard_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/analytics_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/pipeline_analytics.dart';

class FakeAnalyticsDataSource extends DashboardRemoteDataSource {
  FakeAnalyticsDataSource() : super(DioClient());

  int pipelineCalls = 0;
  int timelineCalls = 0;
  Completer<void>? gate;
  Object? error;

  @override
  Future<Map<String, dynamic>> getPipelineAnalytics() async {
    pipelineCalls++;
    final pendingGate = gate;
    if (pendingGate != null) await pendingGate.future;
    final pendingError = error;
    if (pendingError != null) throw pendingError;
    return {
      'success': true,
      'message': 'ok',
      'data': {
        'totalApplications': 25,
        'byStatus': <Map<String, dynamic>>[],
        'conversionRates': {
          'appliedToInterview': 0.5,
          'interviewToOffer': 0.33,
          'overallSuccessRate': 0.08,
        },
        'averageDaysInPipeline': 14.5,
        'topCompanies': <Map<String, dynamic>>[],
        'monthlyTrend': <Map<String, dynamic>>[],
      },
    };
  }

  @override
  Future<Map<String, dynamic>> getTimelineData() async {
    timelineCalls++;
    final pendingGate = gate;
    if (pendingGate != null) await pendingGate.future;
    final pendingError = error;
    if (pendingError != null) throw pendingError;
    return {
      'success': true,
      'message': 'ok',
      'data': [
        {
          'week': '2026-01-05',
          'count': 2,
          'statuses': {'APPLIED': 2},
        },
      ],
    };
  }
}

void main() {
  late FakeAnalyticsDataSource dataSource;
  late AnalyticsRepositoryImpl repository;

  setUp(() {
    dataSource = FakeAnalyticsDataSource();
    repository = AnalyticsRepositoryImpl(dataSource);
  });

  test('concurrent pipeline requests share one in-flight call', () async {
    final gate = Completer<void>();
    dataSource.gate = gate;

    final first = repository.getPipelineAnalytics();
    final second = repository.getPipelineAnalytics();
    final third = repository.getPipelineAnalytics();
    gate.complete();

    final results = await Future.wait([first, second, third]);

    expect(dataSource.pipelineCalls, 1);
    for (final result in results) {
      expect(result.isRight(), isTrue);
      expect(
        result.getOrElse(() => throw StateError('no analytics'))
            .totalApplications,
        25,
      );
    }
  });

  test('concurrent timeline requests share one in-flight call', () async {
    final gate = Completer<void>();
    dataSource.gate = gate;

    final first = repository.getTimelineData();
    final second = repository.getTimelineData();
    gate.complete();

    final results = await Future.wait([first, second]);

    expect(dataSource.timelineCalls, 1);
    for (final result in results) {
      expect(result.isRight(), isTrue);
      expect(result.getOrElse(() => throw StateError('no timeline')).length, 1);
    }
  });

  test('releases the in-flight slot after completion for future fetches',
      () async {
    await repository.getPipelineAnalytics();
    await repository.getPipelineAnalytics();

    expect(dataSource.pipelineCalls, 2);
  });

  test('a failed call clears the slot so the retry reaches the wire',
      () async {
    dataSource.error = DioException.connectionError(
      requestOptions: RequestOptions(path: '/analytics/pipeline'),
      reason: 'offline',
    );

    final failed = await repository.getPipelineAnalytics();
    expect(failed.isLeft(), isTrue);

    dataSource.error = null;
    final retried = await repository.getPipelineAnalytics();

    expect(retried.isRight(), isTrue);
    expect(dataSource.pipelineCalls, 2);
  });

  test('malformed payloads map to a server failure with context', () async {
    dataSource.error = const FormatException('bad shape');

    final result = await repository.getPipelineAnalytics();

    expect(
      result,
      isA<Left<Failure, PipelineAnalytics>>().having(
        (left) => left.value.userMessage,
        'message',
        contains('Invalid server response'),
      ),
    );
  });

  test('network failures surface as retry-friendly network failures',
      () async {
    dataSource.error = DioException.connectionError(
      requestOptions: RequestOptions(path: '/analytics/timeline'),
      reason: 'offline',
    );

    final result = await repository.getTimelineData();

    expect(
      result,
      isA<Left<Failure, List<TimelineEntry>>>().having(
        (left) => left.value.isConnectivityRelated,
        'isConnectivityRelated',
        isTrue,
      ),
    );
  });
}
