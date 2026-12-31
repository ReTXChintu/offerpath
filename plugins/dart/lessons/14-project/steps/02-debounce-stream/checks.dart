import 'dart:async';

import 'lab.dart';
import 'main.dart';

const ms = Duration(milliseconds: 1);

void checks() {
  check('A value comes out once the source has been quiet for the delay', () {
    fakeAsync((time) {
      final source = StreamController<String>();
      final seen = <String>[];
      source.stream.debounce(ms * 300).listen(seen.add);
      source.add('dart');
      time.elapse(ms * 299);
      expect(seen, <String>[], 'After 299 ms');
      time.elapse(ms);
      expect(seen, ['dart'], 'After 300 ms');
    });
  });
  check('Of several fast values only the last comes out', () {
    fakeAsync((time) {
      final source = StreamController<String>();
      final seen = <String>[];
      source.stream.debounce(ms * 300).listen(seen.add);
      for (final text in ['d', 'da', 'dar', 'dart']) {
        source.add(text);
        time.elapse(ms * 100);
      }
      expect(seen, <String>[], '100 ms after the last value');
      time.elapse(ms * 200);
      expect(seen, ['dart'], '300 ms after the last value');
    });
  });
  check('Two bursts give two values', () {
    fakeAsync((time) {
      final source = StreamController<String>();
      final seen = <String>[];
      source.stream.debounce(ms * 300).listen(seen.add);
      source.add('da');
      source.add('dart');
      time.elapse(ms * 1000);
      source.add('fl');
      source.add('flutter');
      time.elapse(ms * 1000);
      expect(seen, ['dart', 'flutter'], 'The values that came out');
    });
  });
  check('When the source closes, the waiting value comes out at once', () {
    fakeAsync((time) {
      final source = StreamController<String>();
      final seen = <String>[];
      source.stream.debounce(ms * 300).listen(seen.add);
      source.add('dart');
      time.elapse(ms * 100);
      source.close();
      time.flushMicrotasks();
      expect(seen, ['dart'], 'Values right after the source closed');
      expect(time.pendingTimers, 0, 'Timers still waiting');
    });
  });
  // Real time here: the close of a stream travels through a Future that Dart made
  // outside the virtual clock, so fakeAsync can't see it arrive.
  check('Then the debounced stream closes too', () async {
    final source = StreamController<String>();
    final seen = <String>[];
    var closed = false;
    source.stream
        .debounce(const Duration(seconds: 30))
        .listen(seen.add, onDone: () => closed = true);
    source.add('dart');
    await pump();
    expect(
      closed,
      false,
      'Whether the debounced stream closed while the source is open',
    );
    await source.close();
    await pump();
    expect(seen, ['dart'], 'Values after the source closed');
    expect(closed, true, 'Whether the debounced stream closed');
  });
  check('A null value is a value too', () {
    fakeAsync((time) {
      final source = StreamController<int?>();
      final seen = <int?>[];
      source.stream.debounce(ms * 300).listen(seen.add);
      source.add(1);
      source.add(null);
      time.elapse(ms * 300);
      expect(seen, [null], 'The values that came out');
      time.elapse(ms * 1000);
      source.close();
      time.flushMicrotasks();
      expect(seen, [null], 'After the source closed with nothing waiting');
    });
  });
  check('Errors pass through', () {
    fakeAsync((time) {
      final source = StreamController<String>();
      final errors = <Object>[];
      source.stream
          .debounce(ms * 300)
          .listen((_) {}, onError: (Object e) => errors.add(e));
      source.addError(StateError('offline'));
      time.flushMicrotasks();
      expect(errors.length, 1, 'Errors the listener got');
    });
  });
  check(
    'Cancelling the listener cancels the source subscription and the timer',
    () {
      fakeAsync((time) {
        final source = StreamController<String>();
        final seen = <String>[];
        final subscription = source.stream.debounce(ms * 300).listen(seen.add);
        source.add('dart');
        time.elapse(ms * 100);
        subscription.cancel();
        time.flushMicrotasks();
        expect(
          source.hasListener,
          false,
          'Whether the source still has a listener',
        );
        expect(time.pendingTimers, 0, 'Timers still waiting after cancel');
        time.elapse(ms * 1000);
        expect(seen, <String>[], 'Values after cancel');
      });
    },
  );
  check('The source is not listened to until the debounced stream is', () {
    fakeAsync((time) {
      final source = StreamController<String>();
      final debounced = source.stream.debounce(ms * 300);
      time.flushMicrotasks();
      expect(
        source.hasListener,
        false,
        'Whether the source has a listener before anyone listens',
      );
      debounced.listen((_) {});
      time.flushMicrotasks();
      expect(
        source.hasListener,
        true,
        'Whether the source has a listener after listening',
      );
    });
  });
}
