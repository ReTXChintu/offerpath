import 'dart:async';

import 'lab.dart';
import 'main.dart';

void checks() {
  check('A first try that works returns its value, with no waiting', () {
    fakeAsync((time) {
      var calls = 0;
      String? result;
      retry(() async {
        calls++;
        return 'ok';
      }).then((value) => result = value);
      time.flushMicrotasks();
      expect(result, 'ok', 'The result');
      expect(calls, 1, 'Calls to the action');
      expect(time.pendingTimers, 0, 'Timers still waiting after a success');
    });
  });
  check(
    'It tries again after the delay, and the delay doubles: 0, 200, 600 ms',
    () {
      fakeAsync((time) {
        final at = <int>[];
        String? result;
        retry(() async {
          at.add(time.elapsed.inMilliseconds);
          if (at.length < 3) throw TimeoutException('slow');
          return 'ok';
        }, attempts: 5).then((value) => result = value);
        time.elapse(const Duration(seconds: 10));
        expect(at, [0, 200, 600], 'When the action was called, in ms');
        expect(result, 'ok', 'The result');
      });
    },
  );
  check('delay: sets the first wait', () {
    fakeAsync((time) {
      final at = <int>[];
      retry<String>(
        () async {
          at.add(time.elapsed.inMilliseconds);
          throw TimeoutException('slow');
        },
        attempts: 4,
        delay: const Duration(milliseconds: 50),
      ).then((_) {}, onError: (Object _) {});
      time.elapse(const Duration(seconds: 10));
      expect(at, [0, 50, 150, 350], 'When the action was called, in ms');
    });
  });
  check('After the last try it fails at once, with the last error', () {
    fakeAsync((time) {
      var calls = 0;
      Object? error;
      retry<String>(() async {
        calls++;
        throw TimeoutException('try $calls');
      }).then(
        (_) {},
        onError: (Object e) {
          error = e;
        },
      );
      time.elapse(const Duration(milliseconds: 600));
      expect(calls, 3, 'Calls to the action with the default attempts');
      ensure(
        error != null,
        'The third try failed at 600 ms, and retry has not failed yet. Do not wait again after the last try.',
      );
      final timeout = expectType<TimeoutException>(
        error,
        'The error retry fails with',
      );
      expect(timeout.message, 'try 3', 'The error’s message');
      time.elapse(const Duration(seconds: 10));
      expect(calls, 3, 'Calls to the action in the end');
    });
  });
  check('retryIf can refuse an error: no more tries', () {
    fakeAsync((time) {
      var calls = 0;
      Object? error;
      retry<String>(() async {
        calls++;
        throw const FormatException('bad input');
      }, retryIf: (e) => e is TimeoutException).then(
        (_) {},
        onError: (Object e) {
          error = e;
        },
      );
      time.elapse(const Duration(seconds: 10));
      expect(calls, 1, 'Calls to the action when retryIf returns false');
      expectType<FormatException>(error, 'The error retry fails with');
    });
  });
  check('retryIf that accepts the error keeps retrying', () {
    fakeAsync((time) {
      var calls = 0;
      String? result;
      retry(() async {
        calls++;
        if (calls < 2) throw TimeoutException('slow');
        return 'ok';
      }, retryIf: (e) => e is TimeoutException).then((value) => result = value);
      time.elapse(const Duration(seconds: 10));
      expect(result, 'ok', 'The result');
      expect(calls, 2, 'Calls to the action');
    });
  });
}
