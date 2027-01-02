import 'package:dartz/dartz.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';

/// UseCase encapsulating the login business logic.
/// Delegates the actual authentication process to the [AuthRepository].
@injectable
class LoginUseCase {
  final AuthRepository repository;
  LoginUseCase(this.repository);

  /// Executes the login operation with email and password.
  Future<Either<Failure, User>> call(String email, String password) async {
    // Fail fast on empty credentials before hitting the network layer
    final trimmedEmail = email.trim();
    if (trimmedEmail.isEmpty) {
      return const Left(Failure.validationFailure(message: 'Email address cannot be empty'));
    }
    if (trimmedEmail.length > 254) {
      return const Left(Failure.validationFailure(
        message: 'Email address is too long',
      ));
    }
    if (RegExp(r'[\u0000-\u001f\u007f]').hasMatch(trimmedEmail) ||
        !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(trimmedEmail)) {
      return const Left(Failure.validationFailure(
        message: 'Please provide a valid email address',
      ));
    }
    if (password.isEmpty) {
      return const Left(Failure.validationFailure(message: 'Password cannot be empty'));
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

    // Normalize the email before the repository forwards it to the backend.
    return repository.login(trimmedEmail.toLowerCase(), password);
  }
}
