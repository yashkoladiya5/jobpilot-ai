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
    throw StateError('configureDependencies() was called more than once');
  }
  _initialized = true;
  developer.log(
    'Initializing Dependency Injection (env: ${environment ?? "default"})...',
    name: 'GetIt',
  );
  getIt.$initGetIt(environment: environment);
  developer.log('Dependency Injection initialized successfully.', name: 'GetIt');
}

bool _initialized = false;
