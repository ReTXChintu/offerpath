import 'dart:async';

import 'lab.dart';
import 'main.dart';

class UserLoggedIn {
  UserLoggedIn(this.name);
  final String name;
}

class CartChanged {
  CartChanged(this.count);
  final int count;
}

void checks() {
  check('A listener gets the events of its type, and only those', () async {
    final bus = EventBus();
    final names = <String>[];
    bus.on<UserLoggedIn>().listen((event) => names.add(event.name));
    bus.fire(UserLoggedIn('Asha'));
    bus.fire(CartChanged(2));
    bus.fire(UserLoggedIn('Ravi'));
    await pump();
    expect(names, ['Asha', 'Ravi'], 'The names the UserLoggedIn listener got');
    bus.dispose();
  });
  check('Many listeners at once, each with its own type', () async {
    final bus = EventBus();
    final first = <String>[];
    final second = <String>[];
    final counts = <int>[];
    bus.on<UserLoggedIn>().listen((event) => first.add(event.name));
    bus.on<UserLoggedIn>().listen((event) => second.add(event.name));
    bus.on<CartChanged>().listen((event) => counts.add(event.count));
    bus.fire(UserLoggedIn('Asha'));
    bus.fire(CartChanged(3));
    await pump();
    expect(first, ['Asha'], 'The first UserLoggedIn listener');
    expect(second, ['Asha'], 'The second UserLoggedIn listener');
    expect(counts, [3], 'The CartChanged listener');
    bus.dispose();
  });
  check('on<Object>() gets every event', () async {
    final bus = EventBus();
    final all = <Object>[];
    bus.on<Object>().listen(all.add);
    bus.fire(UserLoggedIn('Asha'));
    bus.fire('a plain text');
    bus.fire(42);
    await pump();
    expect(all.length, 3, 'Events the on<Object>() listener got');
    bus.dispose();
  });
  check('A listener that joins later misses the earlier events', () async {
    final bus = EventBus();
    bus.fire(CartChanged(1));
    await pump();
    final counts = <int>[];
    bus.on<CartChanged>().listen((event) => counts.add(event.count));
    bus.fire(CartChanged(2));
    await pump();
    expect(counts, [2], 'What the late listener got');
    bus.dispose();
  });
  check('A cancelled listener gets nothing more, the others go on', () async {
    final bus = EventBus();
    final cancelled = <int>[];
    final kept = <int>[];
    final subscription = bus.on<CartChanged>().listen(
      (event) => cancelled.add(event.count),
    );
    bus.on<CartChanged>().listen((event) => kept.add(event.count));
    bus.fire(CartChanged(1));
    await pump();
    await subscription.cancel();
    bus.fire(CartChanged(2));
    await pump();
    expect(cancelled, [1], 'The cancelled listener');
    expect(kept, [1, 2], 'The other listener');
    bus.dispose();
  });
  check('dispose closes the streams, and fire after it does nothing', () async {
    final bus = EventBus();
    var closed = false;
    final counts = <int>[];
    bus.on<CartChanged>().listen(
      (event) => counts.add(event.count),
      onDone: () => closed = true,
    );
    bus.dispose();
    await pump();
    expect(closed, true, 'Whether the listener was told the stream closed');
    bus.fire(CartChanged(9));
    await pump();
    expect(counts, <int>[], 'Events received after dispose');
  });
}
