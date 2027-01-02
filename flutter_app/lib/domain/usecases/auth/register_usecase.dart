import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';

/// UseCase encapsulating the user registration business logic.
/// Delegates account creation to the [AuthRepository].
@injectable
class RegisterUseCase {
  final AuthRepository repository;
  RegisterUseCase(this.repository);

  /// Executes the registration operation.
  Future<Either<Failure, User>> call(
      String email, String password, String name) async {
    // Normalize and fail fast before propagating to the remote datasource.
    final normalizedEmail = email.trim().toLowerCase();
    final trimmedName = name.trim();

    final emailPattern = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
    if (!emailPattern.hasMatch(normalizedEmail) ||
        normalizedEmail.length > 254 ||
        RegExp(r'[\u0000-\u001f\u007f]').hasMatch(normalizedEmail)) {
      return const Left(Failure.validationFailure(
        message: 'Please provide a valid email address',
      ));
    }
    if (password.length < 8) {
      return const Left(Failure.validationFailure(
        message: 'Password must be at least 8 characters long',
      ));
    }
    if (password.length > 128) {
      return const Left(Failure.validationFailure(
        message: 'Password must not exceed 128 characters',
      ));
    }
    if (RegExp(r'[\u0000-\u001f\u007f]').hasMatch(password)) {
      return const Left(Failure.validationFailure(
        message: 'Password contains invalid characters',
      ));
    }
    if (password != password.trim()) {
      return const Left(Failure.validationFailure(
        message: 'Password must not start or end with spaces',
      ));
    }
    if (!RegExp(r'[A-Za-z]').hasMatch(password) ||
        !RegExp(r'[0-9]').hasMatch(password)) {
      return const Left(Failure.validationFailure(
        message: 'Password must contain at least one letter and one number',
      ));
    }
    // Match the backend special-character set exactly: other non-ASCII
    // symbols or control characters do not satisfy the policy.
    if (!RegExp(r'[!@#$%^&*(),.?":{}|<>\[\]\\/~`_+\-=|;]').hasMatch(password)) {
      return const Left(Failure.validationFailure(
        message: 'Password must contain at least one special character',
      ));
    }
    if (RegExp(r'[\u0000-\u001f\u007f-\u009f]').hasMatch(trimmedName)) {
      return const Left(Failure.validationFailure(
        message: 'Name contains invalid characters',
      ));
    }
    final nameLength = trimmedName.runes.length;
    if (nameLength < 2) {
      return const Left(Failure.validationFailure(
        message: 'Name must be at least 2 characters',
      ));
    }
    if (nameLength > 80) {
      return const Left(Failure.validationFailure(
        message: 'Name must not exceed 80 characters',
      ));
    }

    return repository.register(normalizedEmail, password, trimmedName);
  }
}
