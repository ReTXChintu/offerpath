import 'dart:async';

import 'lab.dart';
import 'main.dart';

void checks() {
  check('It returns the right count', () async {
    expect(
      await countPrimesInBackground(100),
      25,
      'countPrimesInBackground(100)',
    );
    expect(await countPrimesInBackground(2), 0, 'countPrimesInBackground(2)');
  });
  check('The main isolate stays free while a big count runs', () async {
    var ticks = 0;
    final timer = Timer.periodic(
      const Duration(milliseconds: 5),
      (_) => ticks++,
    );
    final watch = Stopwatch()..start();
    final count = await countPrimesInBackground(3000000);
    final ms = watch.elapsedMilliseconds;
    timer.cancel();
    expect(count, 216816, 'countPrimesInBackground(3000000)');
    ensure(
      ticks >= 3,
      'The count took $ms ms, and a timer that should tick every 5 ms ticked $ticks times in that time. '
      'The work is still running on the main isolate, which can do nothing else meanwhile.',
    );
  });
}
