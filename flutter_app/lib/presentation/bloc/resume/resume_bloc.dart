import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/usecases/resume/delete_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/get_resumes_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/set_primary_resume_usecase.dart';
import 'package:jobpilot_ai/domain/usecases/resume/upload_resume_usecase.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_event.dart';
import 'package:jobpilot_ai/presentation/bloc/resume/resume_state.dart';

@injectable
class ResumeBloc extends Bloc<ResumeEvent, ResumeState> {
  final GetResumesUseCase _getResumesUseCase;
  final UploadResumeUseCase _uploadResumeUseCase;
  final DeleteResumeUseCase _deleteResumeUseCase;
  final SetPrimaryResumeUseCase _setPrimaryResumeUseCase;

  ResumeBloc(
    this._getResumesUseCase,
    this._uploadResumeUseCase,
    this._deleteResumeUseCase,
    this._setPrimaryResumeUseCase,
  ) : super(const ResumeInitial()) {
    on<LoadResumes>(_onLoadResumes);
    on<UploadResume>(_onUploadResume);
    on<DeleteResume>(_onDeleteResume);
    on<SetPrimaryResume>(_onSetPrimaryResume);
  }

  Future<void> _onLoadResumes(
    LoadResumes event,
    Emitter<ResumeState> emit,
  ) async {
    emit(const ResumeLoading());
    await _loadList(emit);
  }

  Future<void> _onUploadResume(
    UploadResume event,
    Emitter<ResumeState> emit,
  ) async {
    final filePath = event.filePath.toLowerCase();
    if (!filePath.endsWith('.pdf') &&
        !filePath.endsWith('.doc') &&
        !filePath.endsWith('.docx') &&
        !filePath.endsWith('.txt')) {
      emit(const ResumeError(
        'Invalid file format. Only PDF, DOC, DOCX, and TXT are allowed.',
      ));
      return;
    }
    
    emit(const ResumeLoading());
    final result = await _uploadResumeUseCase(event.filePath);
    await result.fold(
      (failure) async => emit(ResumeError(_mapFailureToMessage(failure))),
      (resume) async {
        emit(UploadSuccess(resume));
        await _loadList(emit);
      },
    );
  }

  Future<void> _onDeleteResume(
    DeleteResume event,
    Emitter<ResumeState> emit,
  ) async {
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const ResumeError('Resume id is required'));
      return;
    }
    emit(const ResumeLoading());
    final result = await _deleteResumeUseCase(id);
    await result.fold(
      (failure) async => emit(ResumeError(_mapFailureToMessage(failure))),
      (_) async {
        emit(const ResumeOperationSuccess('Resume deleted successfully'));
        await _loadList(emit);
      },
    );
  }

  Future<void> _onSetPrimaryResume(
    SetPrimaryResume event,
    Emitter<ResumeState> emit,
  ) async {
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const ResumeError('Resume id is required'));
      return;
    }
    emit(const ResumeLoading());
    final result = await _setPrimaryResumeUseCase(id);
    await result.fold(
      (failure) async => emit(ResumeError(_mapFailureToMessage(failure))),
      (_) async {
        emit(const ResumeOperationSuccess('Primary resume updated'));
        await _loadList(emit);
      },
    );
  }

  Future<void> _loadList(Emitter<ResumeState> emit) async {
    final result = await _getResumesUseCase();
    result.fold(
      (failure) => emit(ResumeError(_mapFailureToMessage(failure))),
      (resumes) => emit(ResumesLoaded(resumes)),
    );
  }

  String _mapFailureToMessage(Failure failure) {
    return failure.maybeWhen(
      serverFailure: (message, code) => message,
      networkFailure: (message, code) => message,
      authFailure: (message, code) => message,
      validationFailure: (message, code) => message,
      cacheFailure: (message, code) => message,
      notFoundFailure: (message, code) => message,
      orElse: () => failure.message,
    );
  }
}
