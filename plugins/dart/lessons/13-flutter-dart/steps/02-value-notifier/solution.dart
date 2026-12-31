typedef VoidCallback = void Function();

class ChangeNotifier {
  final List<VoidCallback> _listeners = [];

  bool get hasListeners => _listeners.isNotEmpty;

  void addListener(VoidCallback listener) {
    _listeners.add(listener);
  }

  void removeListener(VoidCallback listener) {
    _listeners.remove(listener);
  }

  void notifyListeners() {
    // A copy: a listener may add or remove listeners while it runs.
    for (final listener in List.of(_listeners)) {
      if (_listeners.contains(listener)) listener();
    }
  }

  void dispose() {
    _listeners.clear();
  }
}

class ValueNotifier<T> extends ChangeNotifier {
  ValueNotifier(this._value);

  T _value;

  T get value => _value;

  set value(T newValue) {
    if (newValue == _value) return;
    _value = newValue;
    notifyListeners();
  }
}
