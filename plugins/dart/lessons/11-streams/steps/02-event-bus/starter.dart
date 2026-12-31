import 'dart:async';

class EventBus {
  // Single-subscription: one listener, ever.
  final StreamController<Object> _controller = StreamController<Object>();

  /// Sends an event to everyone who is listening now.
  void fire(Object event) {
    _controller.add(event);
  }

  /// The events that are a T, and only those.
  Stream<T> on<T>() {
    return _controller.stream.cast<T>();
  }

  void dispose() {
    _controller.close();
  }
}
