import 'dart:async';

/// Delays invoking [action] until [delay] elapses without another call.
class Debouncer {
  final Duration delay;
  Timer? _timer;
  void Function()? _pendingAction;
  bool _disposed = false;

  Debouncer({required this.delay});

  bool get isRunning => _timer?.isActive ?? false;

  /// True when an action is queued and will fire once the delay elapses.
  bool get hasPending => _pendingAction != null;

  /// Alias for [hasPending] for callers that model the state as a pending run.
  bool get isPending => hasPending;

  /// True once [dispose] has run; later calls become no-ops.
  bool get isDisposed => _disposed;

  /// Cancels any pending debounced action without running it.
  void cancel() {
    _timer?.cancel();
    _timer = null;
    _pendingAction = null;
  }

  void call(void Function() action) {
    if (_disposed) return;
    _timer?.cancel();
    _pendingAction = action;
    _timer = Timer(delay, () {
      _timer = null;
      final pending = _pendingAction;
      _pendingAction = null;
      pending?.call();
    });
  }

  /// Runs [action] immediately, discarding any pending debounced call.
  void runNow(void Function() action) {
    if (_disposed) return;
    cancel();
    action();
  }

  /// Executes the pending debounced action now, if one is queued.
  /// Returns true when an action was flushed, false when nothing was pending
  /// or the debouncer has already been disposed.
  bool flush() {
    if (_disposed) return false;
    final action = _pendingAction;
    if (action == null) return false;
    cancel();
    action();
    return true;
  }

  /// Cancels pending work and prevents any further calls. Safe to call more
  /// than once.
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    cancel();
  }
}

/// Allows at most one [action] per [delay] window; later calls are dropped.
class Throttler {
  final Duration delay;
  Timer? _timer;
  bool _isThrottling = false;
  DateTime? _cooldownEndsAt;
  bool _disposed = false;

  Throttler({required this.delay});

  bool get isThrottling => _isThrottling;

  /// True once [dispose] has run; later calls become no-ops.
  bool get isDisposed => _disposed;

  /// Time left in the current cooldown window, or [Duration.zero] when the
  /// next call is already allowed.
  Duration get remaining {
    final endsAt = _cooldownEndsAt;
    if (!_isThrottling || endsAt == null) return Duration.zero;
    final left = endsAt.difference(DateTime.now());
    return left.isNegative ? Duration.zero : left;
  }

  /// Clears the cooldown early so the next call is allowed immediately.
  void reset() {
    _timer?.cancel();
    _timer = null;
    _isThrottling = false;
    _cooldownEndsAt = null;
  }

  void call(void Function() action) {
    if (_disposed || _isThrottling) return;
    _isThrottling = true;
    _cooldownEndsAt = DateTime.now().add(delay);
    _timer = Timer(delay, () {
      _timer = null;
      _isThrottling = false;
      _cooldownEndsAt = null;
    });
    try {
      action();
    } catch (_) {
      // A failed action must not leave the throttle locked until the timer
      // expires; release the cooldown so the user can retry immediately.
      reset();
      rethrow;
    }
  }

  /// Ends the cooldown now and reports how much of it was still remaining,
  /// letting callers decide whether work should be deferred or coalesced.
  Duration flushRemaining() {
    final left = remaining;
    reset();
    return left;
  }

  /// Cancels the cooldown and prevents any further calls. Safe to call more
  /// than once.
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    reset();
  }
}
