import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/data/datasources/remote/job_remote_datasource.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';

import 'support/fake_dio_client.dart';

void main() {
  group('JobRemoteDataSource', () {
    late FakeDioClient client;
    late JobRemoteDataSource dataSource;

    setUp(() {
      client = FakeDioClient();
      dataSource = JobRemoteDataSource(client);
    });

    test('getJobs clamps out-of-range page and limit before requesting',
        () async {
      await dataSource.getJobs(page: 0, limit: 500);

      expect(
        client.requests.single.path,
        ApiConstants.jobsPaged(
          page: 1,
          limit: AppConstants.maxPageSize,
        ),
      );
    });

    test('getJobById trims the id before building the URL', () async {
      await dataSource.getJobById('  job-1  ');

      final request = client.requests.single;
      expect(request.method, 'GET');
      expect(request.path, ApiConstants.jobDetail('job-1'));
    });

    test('job id endpoints reject blank ids without sending a request',
        () async {
      for (final call in <Future<void> Function()>[
        () => dataSource.getJobById('   '),
        () => dataSource.updateJob('', {'status': 'APPLIED'}),
        () => dataSource.deleteJob('\t'),
      ]) {
        await expectLater(call(), throwsA(isA<ValidationException>()));
      }
      expect(client.requests, isEmpty);
    });

    test('updateJob trims the id and sends a PUT with the payload', () async {
      await dataSource.updateJob(' job-1 ', {'status': 'APPLIED'});

      final request = client.requests.single;
      expect(request.method, 'PUT');
      expect(request.path, ApiConstants.jobDetail('job-1'));
      expect(request.data, {'status': 'APPLIED'});
    });

    test('deleteJob treats an empty 204 body as a success envelope', () async {
      client.response = null;

      final result = await dataSource.deleteJob('job-1');

      expect(result, {'success': true});
      expect(client.requests.single.method, 'DELETE');
    });

    test('searchJobs falls back to the paged list for blank queries',
        () async {
      await dataSource.searchJobs('   ', page: 2, limit: 10);

      final request = client.requests.single;
      expect(request.method, 'GET');
      expect(request.path, ApiConstants.jobsPaged(page: 2, limit: 10));
    });

    test('searchJobs trims the query and clamps paging parameters', () async {
      await dataSource.searchJobs('  flutter dev  ', page: -1, limit: 999);

      expect(
        client.requests.single.path,
        ApiConstants.jobsSearch(
          'flutter dev',
          page: 1,
          limit: AppConstants.maxPageSize,
        ),
      );
    });
  });

  group('ResumeRemoteDataSource', () {
    late FakeDioClient client;
    late ResumeRemoteDataSource dataSource;

    setUp(() {
      client = FakeDioClient();
      dataSource = ResumeRemoteDataSource(client);
    });

    test('isSupportedPath accepts supported extensions case-insensitively',
        () {
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/cv.PDF'), isTrue);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/cv.docx'), isTrue);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/cv.txt'), isTrue);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/cv.exe'), isFalse);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/cv'), isFalse);
    });

    test('uploadResume rejects unsupported extensions before any request',
        () async {
      await expectLater(
        dataSource.uploadResume('/tmp/malware.exe'),
        throwsA(isA<ValidationException>()),
      );
      expect(client.requests, isEmpty);
    });

    test('setPrimaryResume trims the id and PATCHes the primary endpoint',
        () async {
      await dataSource.setPrimaryResume('  res-1 ');

      final request = client.requests.single;
      expect(request.method, 'PATCH');
      expect(request.path, ApiConstants.resumeSetPrimary('res-1'));
    });

    test('setPrimaryResume and deleteResume reject blank ids', () async {
      await expectLater(
        dataSource.setPrimaryResume('   '),
        throwsA(isA<ValidationException>()),
      );
      await expectLater(
        dataSource.deleteResume(''),
        throwsA(isA<ValidationException>()),
      );
      expect(client.requests, isEmpty);
    });

    test('deleteResume trims the id and accepts an empty success body',
        () async {
      client.response = null;

      final result = await dataSource.deleteResume(' res-1 ');

      expect(result, {'success': true});
      final request = client.requests.single;
      expect(request.method, 'DELETE');
      expect(request.path, ApiConstants.resumeDetail('res-1'));
    });

    test('getResumes reads the resume collection endpoint', () async {
      await dataSource.getResumes();

      expect(client.requests.single.method, 'GET');
      expect(client.requests.single.path, ApiConstants.resumes);
    });
  });
}
