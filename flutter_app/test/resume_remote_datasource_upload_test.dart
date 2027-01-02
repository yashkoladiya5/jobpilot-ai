import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/api_constants.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/exceptions.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';

import 'support/fake_dio_client.dart';

void main() {
  late Directory tempDir;

  setUp(() async {
    tempDir = await Directory.systemTemp.createTemp('resume_ds_upload_');
  });

  tearDown(() async {
    if (tempDir.existsSync()) {
      await tempDir.delete(recursive: true);
    }
  });

  File createFile(String name, {int length = 8}) {
    final file = File('${tempDir.path}/$name');
    final handle = file.openSync(mode: FileMode.write);
    try {
      handle.truncateSync(length);
    } finally {
      handle.closeSync();
    }
    return file;
  }

  group('ResumeRemoteDataSource upload', () {
    test('maps each supported extension to its backend mime type', () async {
      final expected = <String, String>{
        'cv.pdf': 'application/pdf',
        'cv.doc': 'application/msword',
        'cv.docx':
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'cv.txt': 'text/plain',
        'CV.PDF': 'application/pdf',
      };

      for (final entry in expected.entries) {
        final client = FakeDioClient();
        final dataSource = ResumeRemoteDataSource(client);
        final file = createFile(entry.key);
        client.response = {
          'success': true,
          'message': 'Uploaded',
          'data': {
            'id': 'res-1',
            'userId': 'u1',
            'fileName': entry.key,
            'filePath': file.path,
          },
        };

        final result = await dataSource.uploadResume(file.path);

        expect(result['success'], isTrue, reason: entry.key);
        final request = client.requests.single;
        expect(request.method, 'UPLOAD');
        expect(request.path, ApiConstants.uploadResume);
        final form = request.data! as FormData;
        final upload = form.files.single;
        expect(upload.key, 'resume');
        expect(upload.value.filename, entry.key);
        expect(upload.value.contentType?.mimeType, entry.value,
            reason: entry.key);
      }
    });

    test('strips directory components from the multipart filename', () async {
      final nested = Directory('${tempDir.path}/nested dir')..createSync();
      final file = File('${nested.path}/nested_resume.pdf');
      final handle = file.openSync(mode: FileMode.write);
      handle.truncateSync(4);
      handle.closeSync();

      final client = FakeDioClient();
      final dataSource = ResumeRemoteDataSource(client);

      await dataSource.uploadResume(file.path);

      final form = client.requests.single.data! as FormData;
      expect(form.files.single.value.filename, 'nested_resume.pdf');
    });

    test('strips C1 control characters from the multipart filename', () async {
      final file = createFile('cv\u0085.pdf');
      final client = FakeDioClient();
      final dataSource = ResumeRemoteDataSource(client);

      await dataSource.uploadResume(file.path);

      final form = client.requests.single.data! as FormData;
      expect(form.files.single.value.filename, 'cv.pdf');
    });

    test('rejects a file larger than the upload limit', () async {
      final file = createFile(
        'oversized.pdf',
        length: AppConstants.maxResumeFileSizeBytes + 1,
      );
      final client = FakeDioClient();
      final dataSource = ResumeRemoteDataSource(client);

      await expectLater(
        dataSource.uploadResume(file.path),
        throwsA(
          isA<ValidationException>().having(
            (e) => e.message,
            'message',
            contains('${AppConstants.maxResumeFileSizeMb} MB'),
          ),
        ),
      );
      expect(client.requests, isEmpty);
    });

    test('treats hidden dotfiles and trailing dots as unsupported', () {
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/.pdf'), isFalse);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/cv.'), isFalse);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/v1.2/cv'), isFalse);
      expect(ResumeRemoteDataSource.isSupportedPath('/tmp/v1.2/cv.txt'), isTrue);
    });

    test('rejects a successful envelope with a non-object body', () async {
      final file = createFile('cv.pdf');
      final client = FakeDioClient();
      client.response = '<html>oops</html>';
      final dataSource = ResumeRemoteDataSource(client);

      await expectLater(
        dataSource.uploadResume(file.path),
        throwsA(
          isA<FormatException>().having(
            (e) => e.message,
            'message',
            contains(ApiConstants.uploadResume),
          ),
        ),
      );
    });
  });
}
