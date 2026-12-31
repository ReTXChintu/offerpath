import 'dart:async';

class Debouncer {
  Debouncer(this.delay);

  final Duration delay;
  Timer? _timer;

  /// Runs `action` after `delay`, unless run or cancel is called first.
  void run(void Function() action) {
    _timer?.cancel();
    _timer = Timer(delay, action);
  }

  /// Drops the action that is waiting, if there is one.
  void cancel() {
    _timer?.cancel();
    _timer = null;
  }

  /// Whether an action is waiting to run.
  bool get isPending => _timer?.isActive ?? false;
}
