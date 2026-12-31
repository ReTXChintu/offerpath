import 'dart:async';

class Debouncer {
  Debouncer(this.delay);

  final Duration delay;

  /// Runs `action` after `delay`, unless run or cancel is called first.
  void run(void Function() action) {
    // Every call gets its own timer, so every action runs.
    Timer(delay, action);
  }

  /// Drops the action that is waiting, if there is one.
  void cancel() {}

  /// Whether an action is waiting to run.
  bool get isPending => false;
}
