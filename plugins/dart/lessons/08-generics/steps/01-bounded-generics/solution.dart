class Stack<T> {
  final List<T> _items = [];

  int get length => _items.length;
  bool get isEmpty => _items.isEmpty;

  void push(T item) {
    _items.add(item);
  }

  /// Removes and returns the top item. Throws a StateError when the stack is empty.
  T pop() {
    if (_items.isEmpty) throw StateError('The stack is empty');
    return _items.removeLast();
  }

  /// The top item without removing it, or null when the stack is empty.
  T? get peek => _items.isEmpty ? null : _items.last;
}

/// The largest item, or null for an empty list.
T? largest<T extends Comparable<Object>>(Iterable<T> items) {
  T? best;
  for (final item in items) {
    if (best == null || item.compareTo(best) > 0) best = item;
  }
  return best;
}
