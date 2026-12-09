import 'dart:async';

/// Delays invoking [action] until [delay] elapses without another call.
class Debouncer {
  final Duration delay;
  Timer? _timer;
  void Function()? _pendingAction;

  Debouncer({required this.delay});

  bool get isRunning => _timer?.isActive ?? false;

  /// True when an action is queued and will fire once the delay elapses.
  bool get hasPending => _pendingAction != null;

  /// Cancels any pending debounced action without running it.
  void cancel() {
    _timer?.cancel();
    _timer = null;
    _pendingAction = null;
  }

  void call(void Function() action) {
    _timer?.cancel();
    _pendingAction = action;
    _timer = Timer(delay, () {
      _timer = null;
      _pendingAction = null;
      action();
    });
  }

  /// Runs [action] immediately, discarding any pending debounced call.
  void runNow(void Function() action) {
    _timer?.cancel();
    _pendingAction = null;
    action();
  }

  /// Executes the pending debounced action now, if one is queued.
  /// Returns true when an action was flushed, false when nothing was pending.
  bool flush() {
    final action = _pendingAction;
    if (action != null) {
      _timer?.cancel();
      _timer = null;
      _pendingAction = null;
      action();
      return true;
    }
    return false;
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
    _pendingAction = null;
  }
}

/// Allows at most one [action] per [delay] window; later calls are dropped.
class Throttler {
  final Duration delay;
  Timer? _timer;
  bool _isThrottling = false;

  Throttler({required this.delay});

  bool get isThrottling => _isThrottling;

  /// Clears the cooldown early so the next call is allowed immediately.
  void reset() {
    _timer?.cancel();
    _timer = null;
    _isThrottling = false;
  }

  void call(void Function() action) {
    if (_isThrottling) return;
    action();
    _isThrottling = true;
    _timer = Timer(delay, () {
      _timer = null;
      _isThrottling = false;
    });
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
    _isThrottling = false;
  }
}
