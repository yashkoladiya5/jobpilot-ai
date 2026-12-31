import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/constants/app_constants.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/remote/resume_remote_datasource.dart';
import 'package:jobpilot_ai/data/repositories/resume_repository_impl.dart';
import 'package:mocktail/mocktail.dart';

class _MockResumeRemoteDataSource extends Mock
    implements ResumeRemoteDataSource {}

Map<String, dynamic> _resumeJson({
  String id = 'res-1',
  String fileName = 'resume.pdf',
  String filePath = '/tmp/resume.pdf',
  bool? isPrimary,
}) =>
    {
      'id': id,
      'userId': 'user-1',
      'fileName': fileName,
      'filePath': filePath,
      'isPrimary': ?isPrimary,
    };

void main() {
  late _MockResumeRemoteDataSource remote;
  late ResumeRepositoryImpl repository;
  late Directory tempDir;

  setUp(() async {
    remote = _MockResumeRemoteDataSource();
    repository = ResumeRepositoryImpl(remote);
    tempDir = await Directory.systemTemp.createTemp('resume_repo_edges_');
  });

  tearDown(() async {
    if (tempDir.existsSync()) {
      await tempDir.delete(recursive: true);
    }
  });

  File createFile(String name, {int length = 10}) {
    final file = File('${tempDir.path}/$name');
    final handle = file.openSync(mode: FileMode.write);
    try {
      handle.truncateSync(length);
    } finally {
      handle.closeSync();
    }
    return file;
  }

  group('uploadResume validation', () {
    test('rejects a blank path before touching the remote', () async {
      final result = await repository.uploadResume('   ');
      result.fold(
        (failure) => expect(failure.message, contains('cannot be empty')),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.uploadResume(any()));
    });

    test('rejects an empty file', () async {
      final file = createFile('empty.pdf', length: 0);

      final result = await repository.uploadResume(file.path);

      result.fold(
        (failure) => expect(failure.message, contains('empty')),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.uploadResume(any()));
    });

    test('rejects a file over the backend size limit', () async {
      final file = createFile(
        'huge.pdf',
        length: AppConstants.maxResumeFileSizeBytes + 1,
      );

      final result = await repository.uploadResume(file.path);

      result.fold(
        (failure) => expect(
          failure.message,
          contains('${AppConstants.maxResumeFileSizeMb}MB'),
        ),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.uploadResume(any()));
    });

    test('rejects hidden dotfiles without a base name', () async {
      final result = await repository.uploadResume('${tempDir.path}/.pdf');
      result.fold(
        (failure) =>
            expect(failure.message, contains('Unsupported resume format')),
        (_) => fail('Expected validation failure'),
      );
    });
  });

  group('uploadResume forwarding', () {
    test('uploads supported uppercase extensions and parses the resume',
        () async {
      final file = createFile('My Resume.PDF', length: 12);
      when(() => remote.uploadResume(file.path)).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'Uploaded',
          'data': _resumeJson(fileName: 'My Resume.PDF', filePath: file.path),
        },
      );

      final result = await repository.uploadResume('  ${file.path}  ');

      expect(result.isRight(), isTrue);
      result.fold(
        (_) => fail('Expected success'),
        (resume) {
          expect(resume.id, 'res-1');
          expect(resume.fileName, 'My Resume.PDF');
        },
      );
      verify(() => remote.uploadResume(file.path)).called(1);
    });

    test('surfaces a failed upload envelope from the backend', () async {
      final file = createFile('cv.docx', length: 12);
      when(() => remote.uploadResume(file.path)).thenAnswer(
        (_) async => {
          'success': false,
          'message': 'Virus scan failed',
          'data': null,
        },
      );

      final result = await repository.uploadResume(file.path);

      result.fold(
        (failure) {
          expect(failure, isA<ServerFailure>());
          expect(failure.message, 'Virus scan failed');
        },
        (_) => fail('Expected failure'),
      );
    });
  });

  group('getResumes', () {
    test('deduplicates concurrent calls and clears the in-flight request',
        () async {
      final completer = Completer<Map<String, dynamic>>();
      var calls = 0;
      when(() => remote.getResumes()).thenAnswer((_) {
        calls++;
        if (calls == 1) return completer.future;
        return Future.value({
          'success': true,
          'message': 'ok',
          'data': [_resumeJson(id: 'res-2')],
        });
      });

      final first = repository.getResumes();
      final second = repository.getResumes();
      completer.complete({
        'success': true,
        'message': 'ok',
        'data': [_resumeJson(id: calls == 1 ? 'res-1' : 'other')],
      });

      final results = await Future.wait([first, second]);
      for (final result in results) {
        result.fold(
          (_) => fail('Expected success'),
          (resumes) => expect(resumes.single.id, 'res-1'),
        );
      }
      expect(calls, 1);

      // Once settled, a later call performs a fresh fetch.
      final third = await repository.getResumes();
      third.fold(
        (_) => fail('Expected success'),
        (resumes) => expect(resumes.single.id, 'res-2'),
      );
      expect(calls, 2);
    });

    test('uses the fallback message when the list envelope fails', () async {
      when(() => remote.getResumes()).thenAnswer(
        (_) async => {'success': false, 'message': '  ', 'data': null},
      );

      final result = await repository.getResumes();

      result.fold(
        (failure) => expect(failure.message, 'Failed to load resumes'),
        (_) => fail('Expected failure'),
      );
    });
  });

  group('deleteResume and setPrimaryResume', () {
    test('rejects blank ids without calling the remote', () async {
      final deleteResult = await repository.deleteResume('  ');
      final primaryResult = await repository.setPrimaryResume('');

      deleteResult.fold(
        (failure) =>
            expect(failure.message, 'Resume id cannot be empty'),
        (_) => fail('Expected validation failure'),
      );
      primaryResult.fold(
        (failure) =>
            expect(failure.message, 'Resume id cannot be empty'),
        (_) => fail('Expected validation failure'),
      );
      verifyNever(() => remote.deleteResume(any()));
      verifyNever(() => remote.setPrimaryResume(any()));
    });

    test('trims ids and forwards success and failure envelopes', () async {
      when(() => remote.deleteResume('res-1')).thenAnswer(
        (_) async => {'success': true, 'message': 'Deleted', 'data': null},
      );
      when(() => remote.setPrimaryResume('res-2')).thenAnswer(
        (_) async => {
          'success': true,
          'message': 'Updated',
          'data': _resumeJson(id: 'res-2', isPrimary: true),
        },
      );

      final deleted = await repository.deleteResume('  res-1  ');
      final primary = await repository.setPrimaryResume('  res-2 ');

      expect(deleted.isRight(), isTrue);
      expect(primary.isRight(), isTrue);
      primary.fold(
        (_) => fail('Expected success'),
        (resume) => expect(resume.id, 'res-2'),
      );
      verify(() => remote.deleteResume('res-1')).called(1);
      verify(() => remote.setPrimaryResume('res-2')).called(1);

      when(() => remote.deleteResume('res-3')).thenAnswer(
        (_) async => {'success': false, 'message': 'Cannot delete', 'data': null},
      );
      when(() => remote.setPrimaryResume('res-4')).thenAnswer(
        (_) async => {'success': false, 'message': '', 'data': null},
      );

      final deleteFailure = await repository.deleteResume('res-3');
      final primaryFailure = await repository.setPrimaryResume('res-4');

      deleteFailure.fold(
        (failure) => expect(failure.message, 'Cannot delete'),
        (_) => fail('Expected failure'),
      );
      primaryFailure.fold(
        (failure) =>
            expect(failure.message, 'Failed to set primary resume'),
        (_) => fail('Expected failure'),
      );
    });
  });
}
