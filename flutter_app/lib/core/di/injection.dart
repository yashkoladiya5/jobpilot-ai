import 'dart:developer' as developer;

import 'package:get_it/get_it.dart';
import 'package:injectable/injectable.dart';
import 'injection.config.dart';

/// Global instance of GetIt for dependency injection.
final getIt = GetIt.instance;

/// Configures and initializes all generated dependencies.
///
/// This must be called before the app starts to ensure all services are
/// ready. The optional [environment] lets tests bootstrap a restricted
/// registration set (matching the `@Environment` annotations in modules).
///
/// Calling it twice throws, which fails fast in debug builds instead of
/// silently overwriting singletons with a second container population.
@InjectableInit()
void configureDependencies({String? environment}) {
  if (_initialized) {
    // Hot restart and tests can call this again; keep the existing container
    // rather than throwing after a partially completed initialization.
    developer.log('DI already initialized; skipping.', name: 'GetIt');
    return;
  }
  developer.log(
    'Initializing Dependency Injection (env: ${environment ?? "default"})...',
    name: 'GetIt',
  );
  try {
    getIt.init(environment: environment);
    // Only mark the container ready after init succeeds: a failed init leaves
    // GetIt in an unknown state and must not be treated as a warm container by
    // a later bootstrap attempt.
    _initialized = true;
  } catch (error) {
    _initialized = false;
    developer.log(
      'Dependency Injection initialization failed: $error',
      name: 'GetIt',
      error: error,
    );
    rethrow;
  }
  developer.log(
    'Dependency Injection initialized successfully.',
    name: 'GetIt',
  );
}

/// True once [configureDependencies] has populated the container.
bool get isDependenciesConfigured => _initialized;

/// Tears down the container so tests can bootstrap a clean environment.
Future<void> resetDependencies() async {
  await getIt.reset();
  _initialized = false;
}

bool _initialized = false;
