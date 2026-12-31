import 'dart:async';

class EventBus {
  final StreamController<Object> _controller =
      StreamController<Object>.broadcast();

  /// Sends an event to everyone who is listening now.
  void fire(Object event) {
    if (_controller.isClosed) return;
    _controller.add(event);
  }

  /// The events that are a T, and only those.
  Stream<T> on<T>() {
    return _controller.stream.where((event) => event is T).cast<T>();
  }

  void dispose() {
    _controller.close();
  }
}
