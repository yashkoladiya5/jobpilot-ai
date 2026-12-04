import 'dart:developer' as developer;

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class AppBlocObserver extends BlocObserver {
  @override
  void onCreate(BlocBase bloc) {
    super.onCreate(bloc);
    _log('[BlocObserver] Created: ${bloc.runtimeType}');
  }

  @override
  void onEvent(Bloc bloc, Object? event) {
    super.onEvent(bloc, event);
    _log('[BlocObserver] Event: ${bloc.runtimeType} -> $event');
  }

  @override
  void onTransition(Bloc bloc, Transition transition) {
    super.onTransition(bloc, transition);
    _log('[BlocObserver] Transition: ${bloc.runtimeType} -> ${transition.currentState.runtimeType} => ${transition.nextState.runtimeType}');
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
    // Keep only the last two frames of the log for transitions to avoid noise.
    if (kReleaseMode) return;
    developer.log(message);
  }
}
