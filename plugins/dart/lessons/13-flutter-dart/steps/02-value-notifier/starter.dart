typedef VoidCallback = void Function();

class ChangeNotifier {
  final List<VoidCallback> _listeners = [];

  bool get hasListeners => _listeners.isNotEmpty;

  void addListener(VoidCallback listener) {
    _listeners.add(listener);
  }

  void removeListener(VoidCallback listener) {
    // TODO
  }

  void notifyListeners() {
    // Breaks when a listener removes itself while this loop runs.
    for (final listener in _listeners) {
      listener();
    }
  }

  void dispose() {
    // TODO: forget every listener.
  }
}

class ValueNotifier<T> extends ChangeNotifier {
  ValueNotifier(this._value);

  T _value;

  T get value => _value;

  set value(T newValue) {
    // TODO: notify only when the value really changes.
    _value = newValue;
    notifyListeners();
  }
}
