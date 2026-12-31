import 'lab.dart';
import 'main.dart';

void checks() {
  check('readPort reads a valid port', () {
    expect(readPort({'PORT': '3000'}), 3000, "readPort({'PORT': '3000'})");
    expect(readPort({'PORT': ' 443 '}), 443, "readPort({'PORT': ' 443 '})");
  });
  check('A missing PORT gives 8080', () {
    expect(readPort({}), 8080, 'readPort({})');
  });
  check('A PORT that is not a number throws a ConfigException', () {
    final error = expectThrows<ConfigException>(
      () => readPort({'PORT': 'http'}),
      "readPort({'PORT': 'http'})",
    );
    expect(error.key, 'PORT', 'The exception’s key');
    expect(error.reason, 'must be a number', 'The exception’s reason');
  });
  check('A PORT out of range throws a ConfigException', () {
    for (final bad in ['0', '65536', '-1']) {
      final error = expectThrows<ConfigException>(
        () => readPort({'PORT': bad}),
        "readPort({'PORT': '$bad'})",
      );
      expect(
        error.reason,
        'must be between 1 and 65535',
        "The reason for '$bad'",
      );
    }
    expect(readPort({'PORT': '65535'}), 65535, "readPort({'PORT': '65535'})");
  });
  check('guarded returns the result and calls onDone once', () {
    var done = 0;
    expect(
      guarded(() => 42, fallback: 0, onDone: () => done++),
      42,
      'guarded(() => 42)',
    );
    expect(done, 1, 'Calls to onDone after a success');
  });
  check(
    'A ConfigException gives the fallback, and onDone is still called once',
    () {
      var done = 0;
      final port = guarded<int>(
        () => throw ConfigException('PORT', 'must be a number'),
        fallback: 8080,
        onDone: () => done++,
      );
      expect(port, 8080, 'The result when the body throws a ConfigException');
      expect(done, 1, 'Calls to onDone after the fallback');
    },
  );
  check('Any other error is not caught, and onDone is still called once', () {
    var done = 0;
    expectThrows<StateError>(
      () => guarded<int>(
        () => throw StateError('a bug'),
        fallback: 8080,
        onDone: () => done++,
      ),
      'guarded with a body that throws a StateError',
    );
    expect(done, 1, 'Calls to onDone when an error passes through');
  });
}
