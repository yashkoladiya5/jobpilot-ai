import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/resume.dart';
import 'package:jobpilot_ai/domain/repositories/resume_repository.dart';

@injectable
class UploadResumeUseCase {
  final ResumeRepository repository;
  UploadResumeUseCase(this.repository);

  /// Uploads a resume file, rejecting blank or obviously invalid paths.
  Future<Either<Failure, Resume>> call(String filePath) {
    final path = filePath.trim();
    if (path.isEmpty) {
      return Future.value(
        const Left(Failure.validationFailure(message: 'Please choose a file to upload')),
      );
    }
    if (path.length > 1024 || path.contains(RegExp(r'[\u0000-\u001F]'))) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'That file path looks invalid. Please choose the file again.',
        )),
      );
    }
    final dot = path.lastIndexOf('.');
    final extension = dot > 0 ? path.substring(dot + 1).toLowerCase() : '';
    const allowedExtensions = ['pdf', 'doc', 'docx', 'txt'];
    if (!allowedExtensions.contains(extension)) {
      return Future.value(
        const Left(Failure.validationFailure(
          message: 'Only PDF, DOC, DOCX, and TXT files are supported',
        )),
      );
    }
    return repository.uploadResume(path);
  }
}
