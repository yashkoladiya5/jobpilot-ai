import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/presentation/bloc/app_bloc_observer.dart';

class _CounterBloc extends Bloc<int, int> {
  _CounterBloc() : super(0) {
    on<int>((event, emit) => emit(state + event));
  }
}

void main() {
  group('AppBlocObserver.errorPreview', () {
    test('passes short error text through unchanged', () {
      expect(AppBlocObserver.errorPreview('boom'), 'boom');
      expect(AppBlocObserver.errorPreview(''), '');
    });

    test('keeps a 120-character message intact', () {
      final message = 'a' * 120;
      expect(AppBlocObserver.errorPreview(message), message);
    });

    test('truncates longer messages with an ellipsis', () {
      final preview = AppBlocObserver.errorPreview('b' * 300);
      expect(preview.length, 121);
      expect(preview, 'b' * 120 + '…');
    });

    test('bounds secrets carried in long error strings', () {
      // The whole point of the truncation: a payload-sized error string can
      // never reach the log stream in full.
      final secret = 'token=super-secret-value-${'x' * 500}';
      final preview = AppBlocObserver.errorPreview(Exception(secret));
      expect(preview.length, lessThanOrEqualTo(121));
      expect(preview.contains('x' * 200), isFalse);
    });
  });

  group('AppBlocObserver lifecycle', () {
    test('handles the full bloc lifecycle without throwing', () async {
      final observer = AppBlocObserver();
      final bloc = _CounterBloc();

      observer.onCreate(bloc);
      observer.onEvent(bloc, 2);
      observer.onTransition(
        bloc,
        const Transition<int, int>(currentState: 0, event: 2, nextState: 2),
      );
      // A transition without a recorded event still formats cleanly.
      observer.onTransition(
        bloc,
        const Transition<int, int>(currentState: 2, event: 3, nextState: 5),
      );
      observer.onError(bloc, Exception('failed'), StackTrace.empty);

      await bloc.close();
      // The framework also notifies onClose; calling it directly must stay
      // idempotent and safe after the bloc is gone.
      observer.onClose(bloc);
    });

    test('does not leak timings between instances of the same type', () async {
      // Two blocs of the same runtime type must not overwrite each other's
      // per-instance timing state.
      final observer = AppBlocObserver();
      final first = _CounterBloc();
      final second = _CounterBloc();

      observer.onCreate(first);
      observer.onCreate(second);
      observer.onEvent(first, 1);
      observer.onEvent(second, 1);
      observer.onTransition(
        first,
        const Transition<int, int>(currentState: 0, event: 1, nextState: 1),
      );
      observer.onTransition(
        second,
        const Transition<int, int>(currentState: 0, event: 1, nextState: 1),
      );

      await first.close();
      await second.close();
      observer.onClose(first);
      observer.onClose(second);
    });

    test('survives an error on a closed bloc', () async {
      final observer = AppBlocObserver();
      final bloc = _CounterBloc();
      observer.onCreate(bloc);
      await bloc.close();
      // Observers can outlive a bloc briefly; callbacks must stay safe.
      observer.onError(bloc, StateError('late'), StackTrace.empty);
      observer.onClose(bloc);
    });
  });
}