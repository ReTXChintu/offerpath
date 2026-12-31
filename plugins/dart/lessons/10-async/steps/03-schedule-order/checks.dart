import 'dart:async';

import 'lab.dart';
import 'main.dart';

void checks() {
  check("'now' is logged during the call, and nothing else yet", () async {
    final log = <String>[];
    plan(log.add);
    expect(log, ['now'], 'The log right after plan() returns');
    await pump();
  });
  check("'micro' runs as a microtask: before any timer", () async {
    final log = <String>[];
    Timer.run(() => log.add('a timer made before plan'));
    plan(log.add);
    await Future<void>.microtask(() {});
    expect(log, ['now', 'micro'], 'The log once the microtasks have run');
    await pump();
  });
  check(
    "'event' runs as an event: after the microtasks, in line with other timers",
    () async {
      final log = <String>[];
      Timer.run(() => log.add('timer before'));
      plan(log.add);
      scheduleMicrotask(() => log.add('microtask after'));
      Timer.run(() => log.add('timer after'));
      await pump();
      expect(log, [
        'now',
        'micro',
        'microtask after',
        'timer before',
        'event',
        'timer after',
      ], 'The whole order');
    },
  );
}
