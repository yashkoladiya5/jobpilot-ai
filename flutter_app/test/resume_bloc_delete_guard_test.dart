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

class _CountingRepo implements ResumeRepository {
  int deleteCalls = 0;
  int setPrimaryCalls = 0;

  @override
  Future<Either<Failure, List<Resume>>> getResumes() async => const Right([]);

  @override
  Future<Either<Failure, Resume>> uploadResume(String filePath) async =>
      throw UnimplementedError();

  @override
  Future<Either<Failure, Unit>> deleteResume(String id) async {
    deleteCalls++;
    return const Right(unit);
  }

  @override
  Future<Either<Failure, Resume>> setPrimaryResume(String id) async {
    setPrimaryCalls++;
    return const Left(Failure.serverFailure(message: 'unused'));
  }
}

void main() {
  late _CountingRepo repo;
  late ResumeBloc bloc;

  setUp(() {
    repo = _CountingRepo();
    bloc = ResumeBloc(
      GetResumesUseCase(repo),
      UploadResumeUseCase(repo),
      DeleteResumeUseCase(repo),
      SetPrimaryResumeUseCase(repo),
    );
  });

  tearDown(() => bloc.close());

  blocTest<ResumeBloc, ResumeState>(
    'DeleteResume is ignored while another request is loading',
    seed: () => const ResumeLoading(),
    build: () => bloc,
    act: (bloc) => bloc.add(const DeleteResume('res-1')),
    expect: () => <ResumeState>[],
    verify: (_) => expect(repo.deleteCalls, 0),
  );

  blocTest<ResumeBloc, ResumeState>(
    'SetPrimaryResume is ignored while another request is loading',
    seed: () => const ResumeLoading(),
    build: () => bloc,
    act: (bloc) => bloc.add(const SetPrimaryResume('res-1')),
    expect: () => <ResumeState>[],
    verify: (_) => expect(repo.setPrimaryCalls, 0),
  );

  blocTest<ResumeBloc, ResumeState>(
    'DeleteResume with a blank id is still rejected when idle',
    build: () => bloc,
    act: (bloc) => bloc.add(const DeleteResume('   ')),
    expect: () => [const ResumeError('Resume id is required')],
  );
}
