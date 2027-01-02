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
import 'package:jobpilot_ai/presentation/bloc/resume/resume_state.dart';

class _Repo implements ResumeRepository {
  int getCalls = 0;

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async {
    getCalls++;
    return const Right([]);
  }

  @override
  Future<Either<Failure, Resume>> uploadResume(String filePath) async =>
      throw UnimplementedError();

  @override
  Future<Either<Failure, Unit>> deleteResume(String id) async => const Right(unit);

  @override
  Future<Either<Failure, Resume>> setPrimaryResume(String id) async =>
      throw UnimplementedError();
}

ResumeBloc _bloc(ResumeRepository repo) => ResumeBloc(
      GetResumesUseCase(repo),
      UploadResumeUseCase(repo),
      DeleteResumeUseCase(repo),
      SetPrimaryResumeUseCase(repo),
    );

void main() {
  test('refreshResumes recovers after an ignored in-flight refresh', () async {
    final repo = _Repo();
    final bloc = _bloc(repo);
    addTearDown(bloc.close);

    await bloc.refreshResumes();
    await Future<void>.delayed(Duration.zero);
    expect(repo.getCalls, 1);
    expect(bloc.state, isA<ResumesLoaded>());

    // A refresh triggered while loaded performs another load.
    await bloc.refreshResumes();
    await Future<void>.delayed(Duration.zero);
    expect(repo.getCalls, 2);
  });

  blocTest<ResumeBloc, ResumeState>(
    'refreshResumes is ignored while loading',
    seed: () => const ResumeLoading(),
    build: () => _bloc(_Repo()),
    act: (bloc) async => await bloc.refreshResumes(),
    expect: () => <ResumeState>[],
  );
}
