import 'dart:developer' as developer;

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class AppBlocObserver extends BlocObserver {
  /// Timestamp of the last handled event per bloc instance, used to surface
  /// how long each state transition took. Keyed by identity (Expando) rather
  /// than runtime type so two instances of the same bloc cannot overwrite each
  /// other's timings and closed instances are garbage-collected.
  final Expando<DateTime> _lastEventAt = Expando<DateTime>('lastEventAt');

  @override
  void onCreate(BlocBase bloc) {
    super.onCreate(bloc);
    _log('[BlocObserver] Created: ${bloc.runtimeType}');
  }

  @override
  void onEvent(Bloc bloc, Object? event) {
    super.onEvent(bloc, event);
    _lastEventAt[bloc] = DateTime.now();
    // Log only the event type: `toString()` on auth events can include the
    // submitted email/password and must never reach developer logs.
    _log('[BlocObserver] Event: ${bloc.runtimeType} -> ${event.runtimeType}');
  }

  @override
  void onTransition(Bloc bloc, Transition transition) {
    super.onTransition(bloc, transition);
    final key = bloc.runtimeType.toString();
    final startedAt = _lastEventAt[bloc];
    _lastEventAt[bloc] = null;
    final elapsed = startedAt == null
        ? ''
        : ' (${DateTime.now().difference(startedAt).inMilliseconds}ms)';
    _log(
      '[BlocObserver] Transition: $key -> '
      '${transition.currentState.runtimeType} => '
      '${transition.nextState.runtimeType}$elapsed',
    );
  }

  @override
  void onError(BlocBase bloc, Object error, StackTrace stackTrace) {
    super.onError(bloc, error, stackTrace);
    // Error strings can carry request payloads or tokens; log only a short
    // truncated preview so secrets never reach the developer log stream.
    _log('[BlocObserver] Error: ${bloc.runtimeType} -> ${errorPreview(error)}');
    if (!kReleaseMode && stackTrace.toString().isNotEmpty) {
      developer.log(
        'Stack trace for ${bloc.runtimeType}',
        stackTrace: stackTrace,
        name: 'BlocObserver',
      );
    }
  }

  /// Builds the bounded preview logged for an error: the full text up to 120
  /// characters, truncated with an ellipsis beyond that. Extracted from
  /// [onError] so the privacy-critical truncation is unit-testable.
  @visibleForTesting
  static String errorPreview(Object error) {
    final preview = error.toString();
    return preview.length <= 120 ? preview : '${preview.substring(0, 120)}…';
  }

  @override
  void onClose(BlocBase bloc) {
    super.onClose(bloc);
    _lastEventAt[bloc] = null;
    _log('[BlocObserver] Disposed: ${bloc.runtimeType}');
  }

  void _log(String message) {
    if (kReleaseMode) return;
    developer.log(message, name: 'BlocObserver');
  }
}
