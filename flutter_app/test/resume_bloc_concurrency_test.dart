import 'dart:async';

import 'package:bloc_test/bloc_test.dart';
import 'package:dartz/dartz.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';
import 'package:jobpilot_ai/domain/usecases/resume/delete_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/get_resumes_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/set_primary_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/upload_resume_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_bloc.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_state.dart';

class _ControlledRepo implements ResumeRepository {
  int getCalls = 0;
  Completer<Either<Failure, List<Resume>>>? pending;

  @override
  Future<Either<Failure, List<Resume>>> getResumes() {
    getCalls++;
    final completer = Completer<Either<Failure, List<Resume>>>();
    pending = completer;
    return completer.future;
  }

  @override
  Future<Either<Failure, Resume>> uploadResume(String filePath) async =>
      Right(Resume(
        id: 'r1',
        userId: 'u1',
        fileName: 'cv.pdf',
        filePath: '/tmp/cv.pdf',
        isPrimary: false,
        createdAt: DateTime(2025),
      ));

  @override
  Future<Either<Failure, Unit>> deleteResume(String id) async => const Right(unit);

  @override
  Future<Either<Failure, Resume>> setPrimaryResume(String id) async =>
      const Left(Failure.serverFailure(message: 'unused'));
}

ResumeBloc _bloc(ResumeRepository repo) => ResumeBloc(
      GetResumesUseCase(repo),
      UploadResumeUseCase(repo),
      DeleteResumeUseCase(repo),
      SetPrimaryResumeUseCase(repo),
    );

void main() {
  test('duplicate LoadResumes events share a single repository call', () async {
    final repo = _ControlledRepo();
    final bloc = _bloc(repo);
    addTearDown(bloc.close);

    bloc.add(const LoadResumes());
    await Future<void>.delayed(Duration.zero);
    bloc.add(const LoadResumes());
    await Future<void>.delayed(Duration.zero);

    expect(repo.getCalls, 1);
    repo.pending!.complete(const Right([]));
    await Future<void>.delayed(Duration.zero);
    expect(bloc.state, isA<ResumesLoaded>());
  });

  blocTest<ResumeBloc, ResumeState>(
    'invalid upload event during loading is ignored before validation',
    seed: () => const ResumeLoading(),
    build: () => _bloc(_ControlledRepo()),
    act: (bloc) => bloc.add(const UploadResume('bad.exe')),
    expect: () => <ResumeState>[],
  );
}
