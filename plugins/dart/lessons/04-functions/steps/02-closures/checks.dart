import 'lab.dart';
import 'main.dart';

void checks() {
  check('A counter gives 0, 1, 2', () {
    final next = makeCounter();
    expect([next(), next(), next()], [0, 1, 2], 'Three calls');
  });
  check('start and step are used', () {
    final next = makeCounter(start: 10, step: 5);
    expect(
      [next(), next(), next()],
      [10, 15, 20],
      'makeCounter(start: 10, step: 5), three calls',
    );
  });
  check('Two counters do not share their count', () {
    final a = makeCounter();
    final b = makeCounter(start: 100);
    a();
    a();
    expect(b(), 100, 'The first call of the second counter');
    expect(a(), 2, 'The third call of the first counter');
    expect(b(), 101, 'The second call of the second counter');
  });
  check('memoize calls the function once per argument', () {
    var calls = 0;
    final square = memoize<int, int>((n) {
      calls++;
      return n * n;
    });
    expect(
      [square(4), square(4), square(4)],
      [16, 16, 16],
      'square(4), three times',
    );
    expect(calls, 1, 'Calls to the real function for the same argument');
    expect(square(5), 25, 'square(5)');
    expect(calls, 2, 'Calls after a second argument');
  });
  check('memoize keeps the types: a String in, an int out', () {
    final length = memoize((String text) => text.length);
    expect(length('dart'), 4, "length('dart')");
  });
  check('A null result is remembered too', () {
    var calls = 0;
    final find = memoize<String, String?>((key) {
      calls++;
      return null;
    });
    find('missing');
    find('missing');
    expect(calls, 1, 'Calls to the real function when its result is null');
  });
  check('Two memoized functions have their own memory', () {
    final plusOne = memoize<int, int>((n) => n + 1);
    final timesTwo = memoize<int, int>((n) => n * 2);
    expect(plusOne(5), 6, 'plusOne(5)');
    expect(timesTwo(5), 10, 'timesTwo(5)');
  });
}
