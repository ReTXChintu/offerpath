import 'dart:async';

extension DebounceStream<T> on Stream<T> {
  /// A stream that gives a value only when no newer one came for `delay`.
  Stream<T> debounce(Duration delay) {
    late final StreamController<T> controller;
    StreamSubscription<T>? subscription;
    Timer? timer;
    var hasPending = false;
    late T pending;

    void flush() {
      timer?.cancel();
      timer = null;
      if (!hasPending) return;
      hasPending = false;
      controller.add(pending);
    }

    controller = StreamController<T>(
      onListen: () {
        subscription = listen(
          (value) {
            pending = value;
            hasPending = true;
            timer?.cancel();
            timer = Timer(delay, flush);
          },
          onError: controller.addError,
          onDone: () {
            flush();
            controller.close();
          },
        );
      },
      onCancel: () {
        timer?.cancel();
        timer = null;
        return subscription?.cancel();
      },
    );
    return controller.stream;
  }
}
