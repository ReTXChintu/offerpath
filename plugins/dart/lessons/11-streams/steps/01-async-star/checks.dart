import 'dart:async';

import 'lab.dart';
import 'main.dart';

void checks() {
  check('The first number comes at once, then one each second, down to 0', () {
    fakeAsync((time) {
      final seen = <int>[];
      countdown(3).listen(seen.add);
      time.flushMicrotasks();
      expect(seen, [3], 'Right after listening');
      time.elapse(const Duration(milliseconds: 999));
      expect(seen, [3], 'After 999 ms');
      time.elapse(const Duration(milliseconds: 1));
      expect(seen, [3, 2], 'After 1 second');
      time.elapse(const Duration(seconds: 2));
      expect(seen, [3, 2, 1, 0], 'After 3 seconds');
    });
  });
  check('The stream closes right after 0', () async {
    var closed = false;
    // Settled: the close of some streams (Stream.periodic with take) arrives on
    // the real event loop. No more virtual time passes while it settles, so a
    // stream that waits again after 0 stays open.
    await fakeAsyncSettled((time) {
      countdown(2).listen((_) {}, onDone: () => closed = true);
      time.elapse(const Duration(milliseconds: 1999));
      expect(closed, false, 'Closed before the 0 has come');
      time.elapse(const Duration(milliseconds: 1));
    });
    expect(closed, true, 'Closed at 2 seconds, when the 0 came');
  });
  check('every: sets the time between the numbers', () {
    fakeAsync((time) {
      final seen = <int>[];
      countdown(2, every: const Duration(milliseconds: 100)).listen(seen.add);
      time.elapse(const Duration(milliseconds: 150));
      expect(seen, [2, 1], 'After 150 ms');
      time.elapse(const Duration(milliseconds: 50));
      expect(seen, [2, 1, 0], 'After 200 ms');
    });
  });
  check('Nothing happens until someone listens', () {
    fakeAsync((time) {
      final stream = countdown(2);
      time.elapse(const Duration(seconds: 10));
      final seen = <int>[];
      stream.listen(seen.add);
      time.flushMicrotasks();
      expect(seen, [
        2,
      ], 'Right after listening, 10 seconds after the stream was made');
    });
  });
  check('Cancelling stops the numbers', () {
    fakeAsync((time) {
      final seen = <int>[];
      final subscription = countdown(5).listen(seen.add);
      time.elapse(const Duration(milliseconds: 1500));
      expect(seen, [5, 4], 'After 1.5 seconds');
      subscription.cancel();
      time.elapse(const Duration(seconds: 10));
      expect(seen, [5, 4], '10 seconds after cancel()');
    });
  });
  check('sumStream adds up a stream', () async {
    expect(
      await sumStream(Stream.fromIterable([1, 2, 3, 4])),
      10,
      'The sum of 1, 2, 3, 4',
    );
    expect(
      await sumStream(const Stream<int>.empty()),
      0,
      'The sum of an empty stream',
    );
  });
  check('Together: the sum of a countdown from 4 is 10', () async {
    final sum = await sumStream(
      countdown(4, every: const Duration(milliseconds: 2)),
    );
    expect(sum, 10, 'sumStream(countdown(4))');
  });
}
