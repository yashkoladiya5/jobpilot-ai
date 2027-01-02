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
    // Ignore duplicate loads while another resume request is in flight so
    // list refreshes cannot race and overwrite newer state.
    if (state is ResumeLoading) return;
    emit(const ResumeLoading());
    await _loadList(emit);
  }

  Future<void> _onUploadResume(
    UploadResume event,
    Emitter<ResumeState> emit,
  ) async {
    // Ignore any upload event while a resume request is already running.
    if (state is ResumeLoading) return;
    // Keep the original path casing: lowercasing the whole path would break
    // files with uppercase characters on case-sensitive filesystems (Linux,
    // Android). Only the extension check is case-insensitive.
    final filePath = event.filePath.trim();
    if (filePath.isEmpty) {
      emit(const ResumeError('Select a resume file to upload'));
      return;
    }
    final lowerPath = filePath.toLowerCase();
    if (!lowerPath.endsWith('.pdf') &&
        !lowerPath.endsWith('.doc') &&
        !lowerPath.endsWith('.docx') &&
        !lowerPath.endsWith('.txt')) {
      emit(const ResumeError(
        'Invalid file format. Only PDF, DOC, DOCX, and TXT are allowed.',
      ));
      return;
    }
    emit(const ResumeLoading());
    final result = await _uploadResumeUseCase(filePath);
    if (emit.isDone) return;
    await result.fold(
      (failure) async => emit(ResumeError(failure.userMessage)),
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
    if (state is ResumeLoading) return;
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const ResumeError('Resume id is required'));
      return;
    }
    emit(const ResumeLoading());
    final result = await _deleteResumeUseCase(id);
    if (emit.isDone) return;
    await result.fold(
      (failure) async => emit(ResumeError(failure.userMessage)),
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
    if (state is ResumeLoading) return;
    final id = event.id.trim();
    if (id.isEmpty) {
      emit(const ResumeError('Resume id is required'));
      return;
    }
    emit(const ResumeLoading());
    final result = await _setPrimaryResumeUseCase(id);
    if (emit.isDone) return;
    await result.fold(
      (failure) async => emit(ResumeError(failure.userMessage)),
      (_) async {
        emit(const ResumeOperationSuccess('Primary resume updated'));
        await _loadList(emit);
      },
    );
  }

  Future<void> _loadList(Emitter<ResumeState> emit) async {
    final result = await _getResumesUseCase();
    if (emit.isDone) return;
    result.fold(
      (failure) => emit(ResumeError(failure.userMessage)),
      (resumes) => emit(ResumesLoaded(resumes)),
    );
  }


  /// True while a resume request is in flight.
  bool get isBusy => state is ResumeLoading;

  /// Reloads the resume vault without constructing an event in the UI.
  Future<void> refreshResumes() async => add(const LoadResumes());
}
