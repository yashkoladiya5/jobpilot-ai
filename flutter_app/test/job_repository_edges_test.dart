import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/data/datasources/remote/job_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/job_repository_impl.dart';
import 'package:jobpilot_ai/domain/entities/job_application.dart';
import 'package:jobpilot_ai/domain/repositories/job_repository.dart';
import 'package:mocktail/mocktail.dart';

class _MockJobRemoteDataSource extends Mock implements JobRemoteDataSource {}

Map<String, dynamic> _jobJson({
  String id = 'job-1',
  String companyName = 'Acme',
  String role = 'Engineer',
  String status = 'APPLIED',
}) =>
    {
      'id': id,
      'companyName': companyName,
      'role': role,
      'status': status,
      'appliedDate': '2026-01-01T00:00:00.000Z',
      'jobUrl': 'https://example.com/job',
    };

void main() {
  late _MockJobRemoteDataSource remote;
  late JobRepositoryImpl repository;

  setUp(() {
    remote = _MockJobRemoteDataSource();
    repository = JobRepositoryImpl(remote);
  });

  group('getJobs', () {
    test('deduplicates concurrent list requests and clears in-flight state',
        () async {
      final completer = Completer<Map<String, dynamic>>();
      var calls = 0;
      when(() => remote.getJobs()).thenAnswer((_) {
        calls++;
        if (calls == 1) return completer.future;
        return Future.value({
          'success': true,
          'message': 'ok',
          'data': [_jobJson(id: 'job-2')],
        });
      });

      final first = repository.getJobs();
      final second = repository.getJobs();
      completer.complete({
        'success': true,
        'message': 'ok',
        'data': [_jobJson()],
      });

      final results = await Future.wait([first, second]);
      for (final result in results) {
        result.fold(
          (_) => fail('Expected success'),
          (jobs) => expect(jobs.single.id, 'job-1'),
        );
      }
      expect(calls, 1);

      final third = await repository.getJobs();
      third.fold(
        (_) => fail('Expected success'),
        (jobs) => expect(jobs.single.id, 'job-2'),
      );
      expect(calls, 2);
    });

    test('uses the fallback message when the list envelope fails', () async {
      when(() => remote.getJobs()).thenAnswer(
        (_) async => {'success': false, 'message': ' ', 'data': null},
      );

      final result = await repository.getJobs();

      result.fold(
        (failure) => expect(failure.message, 'Failed to load jobs'),
        (_) => fail('Expected failure'),
      );
    });
  });

  group('getJobById', () {
    test('rejects a blank id without calling the remote', () async {
      final result = await repository.getJobById('   ');

      result.fold(
        (failure) => expect(failure.message, 'Job id cannot be empty'),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.getJobById(any()));
    });

    test('trims the id and maps a missing payload to the not-found fallback',
        () async {
      when(() => remote.getJobById('job-9')).thenAnswer(
        (_) async => {'success': true, 'message': '', 'data': null},
      );

      final result = await repository.getJobById('  job-9 ');

      result.fold(
        (failure) => expect(failure.message, 'Job not found'),
        (_) => fail('Expected failure'),
      );
      verify(() => remote.getJobById('job-9')).called(1);

      when(() => remote.getJobById('job-1')).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'ok',
          'data': _jobJson(),
        },
      );
      final found = await repository.getJobById(' job-1 ');
      found.fold(
        (_) => fail('Expected success'),
        (job) => expect(job.id, 'job-1'),
      );
    });
  });

  group('createJob', () {
    test('rejects blank required fields', () async {
      final result = await repository.createJob(
        const CreateJobParams(companyName: '   ', role: 'Engineer'),
      );

      result.fold(
        (failure) => expect(
          failure.message,
          'Company name and role are required',
        ),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.createJob(any()));
    });

    test('validates the URL scheme and authority', () async {
      final cases = <String, String>{
        'example.com/job': 'must be a valid link',
        'ftp://example.com/job': 'must start with http:// or https://',
        'https://': 'must be a valid link',
      };

      for (final entry in cases.entries) {
        final result = await repository.createJob(
          CreateJobParams(
            companyName: 'Acme',
            role: 'Engineer',
            jobUrl: entry.key,
          ),
        );
        result.fold(
          (failure) =>
              expect(failure.message, contains(entry.value), reason: entry.key),
          (_) => fail('Expected validation failure for ${entry.key}'),
        );
      }
      verifyNever(() => remote.createJob(any()));
    });

    test('omits blank optional fields and includes populated metadata',
        () async {
      when(() => remote.createJob(any())).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'Created',
          'data': _jobJson(id: 'job-new'),
        },
      );

      final result = await repository.createJob(
        CreateJobParams(
          companyName: ' Acme ',
          role: ' Engineer ',
          jobUrl: ' https://example.com/job ',
          salaryRange: '  ',
          location: ' Remote ',
          status: ApplicationStatus.interview,
          notes: '  Referral ',
          resumeId: '   ',
          appliedDate: DateTime.utc(2026, 2, 3),
        ),
      );

      expect(result.isRight(), isTrue);
      final payload = verify(() => remote.createJob(captureAny()))
          .captured
          .single as Map<String, dynamic>;
      expect(payload['companyName'], 'Acme');
      expect(payload['role'], 'Engineer');
      expect(payload['jobUrl'], 'https://example.com/job');
      expect(payload.containsKey('salaryRange'), isFalse);
      expect(payload['location'], 'Remote');
      expect(payload['status'], 'INTERVIEW');
      expect(payload['notes'], 'Referral');
      expect(payload.containsKey('resumeId'), isFalse);
      expect(payload['appliedDate'], DateTime.utc(2026, 2, 3).toIso8601String());
    });

    test('maps malformed response shapes to a server failure', () async {
      when(() => remote.createJob(any())).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'ok',
          'data': 'not-a-map',
        },
      );

      final result = await repository.createJob(
        const CreateJobParams(companyName: 'Acme', role: 'Engineer'),
      );

      result.fold(
        (failure) => expect(
          failure.message,
          contains('Invalid server response'),
        ),
        (_) => fail('Expected failure'),
      );
    });
  });

  group('updateJob', () {
    test('rejects blank ids, invalid URLs and empty payloads', () async {
      final blankId = await repository.updateJob(
        '   ',
        const UpdateJobParams(companyName: 'Acme'),
      );
      expect(blankId.isLeft(), isTrue);

      final badUrl = await repository.updateJob(
        'job-1',
        const UpdateJobParams(jobUrl: 'javascript:alert(1)'),
      );
      badUrl.fold(
        (failure) => expect(failure.message, contains('valid link')),
        (_) => fail('Expected validation failure'),
      );

      final empty = await repository.updateJob(
        'job-1',
        const UpdateJobParams(notes: '   ', location: ''),
      );
      empty.fold(
        (failure) => expect(
          failure.message,
          'No changes were provided to update',
        ),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.updateJob(any(), any()));
    });

    test('sends only cleaned populated fields to the remote', () async {
      when(() => remote.updateJob(any(), any())).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'Updated',
          'data': _jobJson(),
        },
      );

      final result = await repository.updateJob(
        ' job-1 ',
        UpdateJobParams(
          companyName: ' New Co ',
          role: '  ',
          location: 'Berlin',
          status: ApplicationStatus.offer,
          appliedDate: DateTime.utc(2026, 3, 4),
        ),
      );

      expect(result.isRight(), isTrue);
      final captured = verify(() => remote.updateJob('job-1', captureAny()))
          .captured
          .single as Map<String, dynamic>;
      expect(captured['companyName'], 'New Co');
      expect(captured.containsKey('role'), isFalse);
      expect(captured['location'], 'Berlin');
      expect(captured['status'], 'OFFER');
      expect(captured['appliedDate'], DateTime.utc(2026, 3, 4).toIso8601String());
      expect(captured.containsKey('jobUrl'), isFalse);
    });
  });

  group('deleteJob, analytics and search', () {
    test('deleteJob validates ids and forwards a successful envelope',
        () async {
      final blank = await repository.deleteJob(' ');
      expect(blank.isLeft(), isTrue);
      verifyNever(() => remote.deleteJob(any()));

      when(() => remote.deleteJob('job-1')).thenAnswer(
        (_) async => {'success': true, 'message': 'Deleted', 'data': null},
      );
      final deleted = await repository.deleteJob(' job-1 ');
      expect(deleted.isRight(), isTrue);
      verify(() => remote.deleteJob('job-1')).called(1);

      when(() => remote.deleteJob('job-2')).thenAnswer(
        (_) async => {'success': false, 'message': 'In use', 'data': null},
      );
      final failure = await repository.deleteJob('job-2');
      failure.fold(
        (f) => expect(f.message, 'In use'),
        (_) => fail('Expected failure'),
      );
    });

    test('getJobsAnalytics maps success, null payloads and failures',
        () async {
      when(() => remote.getJobsAnalytics()).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'ok',
          'data': {'total': 3},
        },
      );
      final success = await repository.getJobsAnalytics();
      success.fold(
        (_) => fail('Expected success'),
        (data) => expect(data['total'], 3),
      );

      when(() => remote.getJobsAnalytics()).thenAnswer(
        (_) async => {'success': true, 'message': 'ok', 'data': null},
      );
      final empty = await repository.getJobsAnalytics();
      empty.fold(
        (_) => fail('Expected success'),
        (data) => expect(data, isEmpty),
      );

      when(() => remote.getJobsAnalytics()).thenAnswer(
        (_) async => {
          'success': false,
          'message': '',
          'data': null,
          'errors': [{'message': 'Analytics offline'}],
        },
      );
      final failure = await repository.getJobsAnalytics();
      failure.fold(
        (f) => expect(f.message, 'Analytics offline'),
        (_) => fail('Expected failure'),
      );
    });

    test('searchJobs validates the query and trims it before calling',
        () async {
      final blank = await repository.searchJobs('   ');
      blank.fold(
        (failure) =>
            expect(failure.message, 'Search query cannot be empty'),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.searchJobs(any()));

      when(() => remote.searchJobs('flutter')).thenAnswer(
        (_) async => {
          'success': false,
          'message': '',
          'data': null,
        },
      );
      final failure = await repository.searchJobs(' flutter ');
      failure.fold(
        (f) => expect(f.message, 'Job search failed'),
        (_) => fail('Expected failure'),
      );
      verify(() => remote.searchJobs('flutter')).called(1);
    });
  });
}
