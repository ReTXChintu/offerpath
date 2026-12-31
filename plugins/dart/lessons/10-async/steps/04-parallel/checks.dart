import 'dart:async';

import 'lab.dart';
import 'main.dart';

const delays = {'a': 100, 'b': 300, 'c': 200};

void checks() {
  check('Returns each value under its id', () async {
    final result = await fetchAll(['a', 'b'], (id) async => 'user $id');
    expect(result, {'a': 'user a', 'b': 'user b'}, "fetchAll(['a', 'b'], ...)");
  });
  check('No ids give an empty map', () async {
    expect(
      await fetchAll([], (id) async => 'user $id'),
      <String, String>{},
      'fetchAll([], ...)',
    );
  });
  check('Every fetch starts before any of them finishes', () {
    fakeAsync((time) {
      var started = 0;
      Future<String> fetch(String id) async {
        started++;
        await Future<void>.delayed(Duration(milliseconds: delays[id]!));
        return 'user $id';
      }

      fetchAll(['a', 'b', 'c'], fetch);
      time.flushMicrotasks();
      expect(started, 3, 'Fetches started before any time has passed');
      time.elapse(const Duration(seconds: 1));
    });
  });
  check('Fetches of 100, 300 and 200 ms are all done after 300 ms', () {
    fakeAsync((time) {
      Map<String, String>? result;
      Future<String> fetch(String id) async {
        await Future<void>.delayed(Duration(milliseconds: delays[id]!));
        return 'user $id';
      }

      fetchAll(['a', 'b', 'c'], fetch).then((value) => result = value);
      time.elapse(const Duration(milliseconds: 300));
      ensure(
        result != null,
        'After 300 ms the result is not ready. One after another these fetches take 600 ms; started together they take 300.',
      );
      expect(result, {
        'a': 'user a',
        'b': 'user b',
        'c': 'user c',
      }, 'The result');
      expect(result?.keys.toList(), ['a', 'b', 'c'], 'The order of the keys');
    });
  });
  check(
    'One failing fetch makes the whole call fail with that error',
    () async {
      final error = await expectThrowsAsync<StateError>(
        () => fetchAll(['a', 'x'], (id) async {
          if (id == 'x') throw StateError('no user x');
          return 'user $id';
        }),
        'fetchAll with a fetch that fails',
      );
      expect(error.message, 'no user x', 'The error’s message');
    },
  );
}
