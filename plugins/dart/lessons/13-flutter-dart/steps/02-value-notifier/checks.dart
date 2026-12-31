import 'lab.dart';
import 'main.dart';

class Cart extends ChangeNotifier {
  final List<String> items = [];

  void add(String item) {
    items.add(item);
    notifyListeners();
  }
}

void checks() {
  check(
    'A listener is called when the value changes, and reads the new value',
    () {
      final counter = ValueNotifier<int>(0);
      final seen = <int>[];
      counter.addListener(() => seen.add(counter.value));
      counter.value = 1;
      counter.value = 2;
      expect(seen, [1, 2], 'The values the listener saw');
    },
  );
  check('Setting the same value again does not notify', () {
    final name = ValueNotifier<String>('Asha');
    var calls = 0;
    name.addListener(() => calls++);
    name.value = 'Asha';
    expect(calls, 0, 'Calls after setting the value it already had');
    name.value = 'Ravi';
    name.value = 'Ravi';
    expect(calls, 1, 'Calls after one real change, set twice');
  });
  check('Listeners are called in the order they were added', () {
    final counter = ValueNotifier<int>(0);
    final order = <String>[];
    counter.addListener(() => order.add('first'));
    counter.addListener(() => order.add('second'));
    counter.value = 1;
    expect(order, ['first', 'second'], 'The order of the calls');
  });
  check('A removed listener is not called again', () {
    final counter = ValueNotifier<int>(0);
    var calls = 0;
    void listener() => calls++;
    counter.addListener(listener);
    counter.value = 1;
    counter.removeListener(listener);
    counter.value = 2;
    expect(calls, 1, 'Calls to a listener removed after the first change');
    expect(
      counter.hasListeners,
      false,
      'hasListeners after removing the only listener',
    );
  });
  check('A listener may remove itself while it is being called', () {
    final counter = ValueNotifier<int>(0);
    final order = <String>[];
    late final VoidCallback once;
    once = () {
      order.add('once');
      counter.removeListener(once);
    };
    counter.addListener(once);
    counter.addListener(() => order.add('always'));
    counter.value = 1;
    counter.value = 2;
    expect(order, ['once', 'always', 'always'], 'The calls over two changes');
  });
  check('A class that extends ChangeNotifier notifies when it says so', () {
    final cart = Cart();
    var calls = 0;
    cart.addListener(() => calls++);
    cart.add('pen');
    cart.add('ink');
    expect(calls, 2, 'Calls after two cart.add(...)');
  });
  check('After dispose nobody is called', () {
    final counter = ValueNotifier<int>(0);
    var calls = 0;
    counter.addListener(() => calls++);
    counter.addListener(() => calls++);
    counter.dispose();
    expect(counter.hasListeners, false, 'hasListeners after dispose');
    counter.value = 5;
    expect(calls, 0, 'Calls after dispose');
  });
}
