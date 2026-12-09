import 'dart:developer' as developer;

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class AppBlocObserver extends BlocObserver {
  /// Timestamp of the last handled event per bloc, used to surface how long
  /// each state transition took.
  final Map<String, DateTime> _lastEventAt = {};

  @override
  void onCreate(BlocBase bloc) {
    super.onCreate(bloc);
    _log('[BlocObserver] Created: ${bloc.runtimeType}');
  }

  @override
  void onEvent(Bloc bloc, Object? event) {
    super.onEvent(bloc, event);
    _lastEventAt[bloc.runtimeType.toString()] = DateTime.now();
    // Log only the event type: `toString()` on auth events can include the
    // submitted email/password and must never reach developer logs.
    _log('[BlocObserver] Event: ${bloc.runtimeType} -> ${event.runtimeType}');
  }

  @override
  void onTransition(Bloc bloc, Transition transition) {
    super.onTransition(bloc, transition);
    final key = bloc.runtimeType.toString();
    final startedAt = _lastEventAt.remove(key);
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
    _log('[BlocObserver] Error: ${bloc.runtimeType} -> $error');
    if (!kReleaseMode && stackTrace.toString().isNotEmpty) {
      developer.log(
        'Stack trace for ${bloc.runtimeType}',
        stackTrace: stackTrace,
        name: 'BlocObserver',
      );
    }
  }

  @override
  void onClose(BlocBase bloc) {
    super.onClose(bloc);
    _log('[BlocObserver] Disposed: ${bloc.runtimeType}');
  }

  void _log(String message) {
    if (kReleaseMode) return;
    developer.log(message, name: 'BlocObserver');
  }
}
