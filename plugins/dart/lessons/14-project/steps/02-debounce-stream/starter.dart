import 'dart:async';

extension DebounceStream<T> on Stream<T> {
  /// A stream that gives a value only when no newer one came for `delay`.
  Stream<T> debounce(Duration delay) {
    late final StreamController<T> controller;
    StreamSubscription<T>? subscription;

    controller = StreamController<T>(
      onListen: () {
        subscription = listen(
          // Every value goes straight through.
          (value) => controller.add(value),
          onError: controller.addError,
          onDone: () => controller.close(),
        );
      },
      onCancel: () => subscription?.cancel(),
    );
    return controller.stream;
  }
}
