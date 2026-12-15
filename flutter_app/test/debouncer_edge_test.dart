import 'package:flutter_test/flutter_test.dart';
import 'package:jobpilot_ai/core/utils/debouncer.dart';

void main() {
  test('runNow discards a pending debounced action', () {
    final debouncer = Debouncer(delay: const Duration(seconds: 5));
    var pendingRuns = 0;
    var immediateRuns = 0;
    debouncer(() => pendingRuns++);
    expect(debouncer.hasPending, isTrue);
    debouncer.runNow(() => immediateRuns++);
    expect(immediateRuns, 1);
    expect(pendingRuns, 0);
    expect(debouncer.hasPending, isFalse);
    debouncer.dispose();
  });

  test('flush executes a queued action once', () {
    final debouncer = Debouncer(delay: const Duration(seconds: 5));
    var runs = 0;
    debouncer(() => runs++);
    expect(debouncer.flush(), isTrue);
    expect(debouncer.flush(), isFalse);
    expect(runs, 1);
    debouncer.dispose();
  });

  test('throttler reset allows an immediate next call', () {
    final throttler = Throttler(delay: const Duration(seconds: 5));
    var runs = 0;
    throttler(() => runs++);
    throttler(() => runs++);
    expect(runs, 1);
    throttler.reset();
    throttler(() => runs++);
    expect(runs, 2);
    throttler.dispose();
  });
}
