import 'dart:convert';

import 'package:dartz/dartz.dart';
import 'package:dio/dio.dart';
import 'package:injectable/injectable.dart';
import 'package:jobpilot_ai/core/errors/dio_error_mapper.dart';
import 'package:jobpilot_ai/core/errors/failures.dart';
import 'package:jobpilot_ai/data/datasources/local/auth_local_datasource.dart';
import 'package:jobpilot_ai/data/datasources/remote/auth_remote_datasource.dart';
import 'package:jobpilot_ai/data/models/api_response_model.dart';
import 'package:jobpilot_ai/data/models/envelope.dart';
import 'package:jobpilot_ai/domain/entities/user.dart';
import 'package:jobpilot_ai/domain/repositories/auth_repository.dart';

/// Concrete implementation of the AuthRepository.
/// Coordinates between local cache and remote API to manage user sessions.
@LazySingleton(as: AuthRepository)
class AuthRepositoryImpl implements AuthRepository {
  final AuthRemoteDataSource _remoteDataSource;
  final AuthLocalDataSource _localDataSource;

  AuthRepositoryImpl(this._remoteDataSource, this._localDataSource);

  @override
  Future<Either<Failure, User>> login(String email, String password) async {
    try {
      final response = await _remoteDataSource.login(
        email.trim(),
        password,
      );
      return await _persistSession(response);
    } on DioException catch (e) {
      return Left(mapDioError(e, fallbackMessage: 'An unexpected network error occurred'));
    } on FormatException catch (e) {
      return Left(
        Failure.serverFailure(
          message: 'Invalid authentication response: ${e.message}',
        ),
      );
    } on TypeError {
      return const Left(
        Failure.serverFailure(message: 'Malformed authentication response'),
      );
    } catch (_) {
      return const Left(
        Failure.unknownFailure(message: 'Unexpected error during authentication'),
      );
    }
  }

  @override
  Future<Either<Failure, User>> register(
      String email, String password, String name) async {
    try {
      final response = await _remoteDataSource.register(
        email.trim(),
        password,
        name.trim(),
      );
      return await _persistSession(response);
    } on DioException catch (e) {
      return Left(mapDioError(e, fallbackMessage: 'An unexpected network error occurred'));
    } on FormatException catch (e) {
      return Left(
        Failure.serverFailure(
          message: 'Invalid authentication response: ${e.message}',
        ),
      );
    } on TypeError {
      return const Left(
        Failure.serverFailure(message: 'Malformed authentication response'),
      );
    } catch (_) {
      return const Left(
        Failure.unknownFailure(message: 'Unexpected error during registration'),
      );
    }
  }

  /// Extracts the user and token from a login/register response envelope and
  /// persists the session locally before returning the user.
  Future<Either<Failure, User>> _persistSession(
    Map<String, dynamic> response,
  ) async {
    try {
      final apiResponse = ApiResponseModel<Map<String, dynamic>>.fromJson(
        response,
        parseJsonMap,
      );
      if (apiResponse.isFailure) {
        return Left(
          envelopeFailure(apiResponse, 'Authentication failed'),
        );
      }
      final data = apiResponse.data;
      if (data == null) {
        return const Left(Failure.serverFailure(message: 'No data returned'));
      }
      final userJson = data['user'];
      final token = data['token'];
      final trimmedToken = token is String ? token.trim() : '';
      if (userJson is! Map || trimmedToken.isEmpty) {
        return const Left(Failure.serverFailure(
          message: 'Malformed authentication response',
        ));
      }
      final user = User.fromJson(Map<String, dynamic>.from(userJson));
      try {
        await _localDataSource.saveToken(trimmedToken);
        await _localDataSource.saveUserData(jsonEncode(user.toJson()));
      } catch (_) {
        // Never leave a half-written session behind: if the profile cannot be
        // stored, drop the token too so the user is not treated as signed in.
        try {
          await _localDataSource.deleteToken();
        } catch (_) {}
        return const Left(
          Failure.cacheFailure(message: 'Failed to save session data'),
        );
      }
      return Right(user);
    } on FormatException catch (e) {
      return Left(
        Failure.serverFailure(
          message: 'Invalid authentication response: ${e.message}',
        ),
      );
    } on TypeError {
      return const Left(
        Failure.serverFailure(message: 'Malformed authentication response'),
      );
    } catch (_) {
      return const Left(
        Failure.unknownFailure(
          message: 'Unexpected error while processing authentication response',
        ),
      );
    }
  }

  @override
  Future<Either<Failure, User>> getMe() async {
    try {
      final response = await _remoteDataSource.getMe();
      final apiResponse = ApiResponseModel<User>.fromJson(
        response,
        (data) => User.fromJson(parseJsonMap(data)),
      );
      if (apiResponse.isFailure) {
        return Left(envelopeFailure(apiResponse, 'Failed to load profile'));
      }
      final user = apiResponse.data;
      if (user == null) {
        return const Left(Failure.serverFailure(message: 'No user data returned'));
      }
      try {
        await _localDataSource.saveUserData(jsonEncode(user.toJson()));
      } catch (_) {
        return const Left(
          Failure.cacheFailure(message: 'Failed to cache profile data'),
        );
      }
      return Right(user);
    } on DioException catch (e) {
      return Left(mapDioError(e, fallbackMessage: 'An unexpected network error occurred'));
    } on FormatException catch (e) {
      return Left(
        Failure.serverFailure(
          message: 'Invalid profile response: ${e.message}',
        ),
      );
    } on TypeError {
      return const Left(
        Failure.serverFailure(message: 'Malformed profile response'),
      );
    } catch (_) {
      return const Left(
        Failure.unknownFailure(message: 'Unexpected error while loading profile'),
      );
    }
  }

  @override
  Future<Either<Failure, void>> logout() async {
    try {
      await _localDataSource.clearSession();
      return const Right(null);
    } catch (e) {
      return const Left(Failure.cacheFailure(message: 'Failed to clear session data'));
    }
  }

  @override
  Future<bool> isAuthenticated() async {
    try {
      return await _localDataSource.isAuthenticated();
    } catch (_) {
      return false;
    }
  }
}
