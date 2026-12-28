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

  test('remaining reports the cooldown window and clears when it expires',
      () async {
    final throttler = Throttler(delay: const Duration(milliseconds: 40));
    var runs = 0;

    expect(throttler.isThrottling, isFalse);
    expect(throttler.remaining, Duration.zero);

    throttler(() => runs++);
    throttler(() => runs++);
    expect(runs, 1);
    expect(throttler.isThrottling, isTrue);
    expect(throttler.remaining, greaterThan(Duration.zero));
    expect(throttler.remaining, lessThanOrEqualTo(const Duration(milliseconds: 40)));

    await Future<void>.delayed(const Duration(milliseconds: 60));

    expect(throttler.isThrottling, isFalse);
    expect(throttler.remaining, Duration.zero);
    throttler(() => runs++);
    expect(runs, 2);
    throttler.dispose();
  });

  test('flushRemaining ends the cooldown and reports the remainder', () {
    final throttler = Throttler(delay: const Duration(seconds: 5));
    var runs = 0;
    throttler(() => runs++);

    final left = throttler.flushRemaining();

    expect(left, greaterThan(Duration.zero));
    expect(throttler.isThrottling, isFalse);
    expect(throttler.remaining, Duration.zero);
    // The next call is allowed immediately after the flush.
    throttler(() => runs++);
    expect(runs, 2);
    throttler.dispose();
  });

  test('a throwing action releases the throttle for an immediate retry', () {
    final throttler = Throttler(delay: const Duration(seconds: 5));
    var runs = 0;

    expect(
      () => throttler(() => throw StateError('action failed')),
      throwsStateError,
    );

    // A failed action must not lock the throttle until the timer expires.
    expect(throttler.isThrottling, isFalse);
    expect(throttler.remaining, Duration.zero);

    throttler(() => runs++);
    expect(runs, 1);
    throttler.dispose();
  });

  test('a disposed throttler drops later calls', () {
    final throttler = Throttler(delay: const Duration(seconds: 5));
    var runs = 0;
    throttler(() => runs++);
    throttler.dispose();

    expect(throttler.isDisposed, isTrue);
    expect(throttler.isThrottling, isFalse);
    // Disposing twice stays a no-op.
    throttler.dispose();
    throttler(() => runs++);
    expect(runs, 1);
  });

  test('debouncer exposes running, pending and disposed state', () {
    final debouncer = Debouncer(delay: const Duration(seconds: 5));
    var runs = 0;

    expect(debouncer.isDisposed, isFalse);
    expect(debouncer.isRunning, isFalse);
    expect(debouncer.isPending, isFalse);

    debouncer(() => runs++);
    expect(debouncer.isRunning, isTrue);
    expect(debouncer.hasPending, isTrue);
    expect(debouncer.isPending, isTrue);

    debouncer.dispose();
    expect(debouncer.isDisposed, isTrue);
    expect(debouncer.isRunning, isFalse);
    expect(debouncer.isPending, isFalse);
    // A disposed debouncer drops further calls.
    debouncer(() => runs++);
    expect(debouncer.flush(), isFalse);
    expect(runs, 0);
  });
}
