class Stack<T> {
  final List<T> _items = [];

  int get length => _items.length;
  bool get isEmpty => _items.isEmpty;

  void push(T item) {
    // TODO
  }

  /// Removes and returns the top item. Throws a StateError when the stack is empty.
  T pop() {
    throw UnimplementedError('pop is not written yet');
  }

  /// The top item without removing it, or null when the stack is empty.
  T? get peek => null;
}

/// The largest item, or null for an empty list.
T? largest<T extends Comparable<Object>>(Iterable<T> items) {
  // TODO
  return null;
}
