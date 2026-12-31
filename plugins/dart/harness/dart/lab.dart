// Offerpath's check library for the Dart plugin: a tiny `package:test`,
// written here so a check never needs a package download (docs/learn.md,
// "Node plugins"). Needs Dart 3.0 or newer; only dart: libraries.
//
// A step's hidden checks (checks.dart) look like this:
//
//   import 'lab.dart';
//   import 'main.dart';          // the learner's code
//
//   void checks() {
//     check('greet uses the name', () {
//       expect(greet('Asha'), 'Hello, Asha!', "greet('Asha')");
//     });
//     check('waits 300 ms', () {
//       fakeAsync((time) {
//         ...
//         time.elapse(const Duration(milliseconds: 300));
//       });
//     });
//   }
//
// What a check can use:
//   check(label, body, {timeout})   one line in the step's check list; `body` may be async
//   expect(actual, expected, [what])  deep equality for lists, sets and maps, with expected and got
//   ensure(condition, message)      a plain condition
//   fail(message)
//   expectThrows<T>(() => ..., [what])        returns the error, to look at it
//   expectThrowsAsync<T>(() => ..., [what])   the same for a Future
//   expectType<T>(value, [what])
//   expectClose(actual, expected, [what])     doubles
//   printed()                       the lines the code printed in this check
//   pump([turns])                   lets the real event loop run (timers with no delay)
//   fakeAsync((time) { ... })       virtual time: time.elapse(d), time.flushMicrotasks(),
//                                   time.now (for an injected clock), time.pendingTimers
//   await fakeAsyncSettled((time) { ... })   the same, then work that left for the real
//                                   event loop is let finish (a stream's onDone)
//
// harness/dart/run.dart calls `runChecks`. Results go to stdout as one JSON
// line per event after a marker that harness/index.mjs gives this run.
// ignore_for_file: avoid_print
import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:io';

/// A check that did not hold. `expected` and `got` show in the check line.
class CheckFailure implements Exception {
  CheckFailure(this.message, {this.expected, this.got});
  final String message;
  final String? expected;
  final String? got;
  @override
  String toString() => message;
}

typedef CheckBody = FutureOr<void> Function();

class _Check {
  _Check(this.label, this.body, this.timeout);
  final String label;
  final CheckBody body;
  final Duration? timeout;
}

final _checks = <_Check>[];

/// Adds one check. They run in order, each with its own time limit.
void check(String label, CheckBody body, {Duration? timeout}) {
  _checks.add(_Check(label, body, timeout));
}

Never fail(String message) => throw CheckFailure(message);

void ensure(bool condition, String message) {
  if (!condition) fail(message);
}

/// Deep equality: lists, sets, maps and other iterables by their items.
void expect(Object? actual, Object? expected, [String? what]) {
  if (_same(actual, expected)) return;
  final e = show(expected);
  final g = show(actual);
  throw CheckFailure(
    what == null ? 'Expected $e, got $g.' : '$what: expected $e, got $g.',
    expected: e,
    got: g,
  );
}

void expectClose(
  num actual,
  num expected, [
  String? what,
  double tolerance = 1e-9,
]) {
  if ((actual - expected).abs() <= tolerance) return;
  throw CheckFailure(
    what == null
        ? 'Expected $expected, got $actual.'
        : '$what: expected $expected, got $actual.',
    expected: '$expected',
    got: '$actual',
  );
}

T expectType<T>(Object? value, [String? what]) {
  if (value is T) return value;
  throw CheckFailure(
    '${what ?? 'The value'} should be a $T, but it is ${_typeName(value)}.',
    expected: '$T',
    got: _typeName(value),
  );
}

/// Runs `body`, which must throw a `T`. Returns the error.
T expectThrows<T extends Object>(void Function() body, [String? what]) {
  final name = what ?? 'This call';
  try {
    body();
  } on CheckFailure {
    rethrow;
  } catch (e) {
    if (e is T) return e;
    throw CheckFailure(
      '$name should throw $T, but it threw ${_describe(e)}.',
      expected: '$T',
      got: _typeName(e),
    );
  }
  throw CheckFailure(
    '$name should throw $T, but it returned normally.',
    expected: '$T',
    got: 'no error',
  );
}

/// Awaits `body()`, which must fail with a `T`. Returns the error.
Future<T> expectThrowsAsync<T extends Object>(
  Future<void> Function() body, [
  String? what,
]) async {
  final name = what ?? 'This call';
  try {
    await body();
  } on CheckFailure {
    rethrow;
  } catch (e) {
    if (e is T) return e;
    throw CheckFailure(
      '$name should fail with $T, but it failed with ${_describe(e)}.',
      expected: '$T',
      got: _typeName(e),
    );
  }
  throw CheckFailure(
    '$name should fail with $T, but it completed normally.',
    expected: '$T',
    got: 'no error',
  );
}

/// The lines the code printed during this check, oldest first.
List<String> printed() =>
    List.of((Zone.current[#labLogs] as List<String>?) ?? const []);

/// Lets the real event loop turn: microtasks and timers with no delay run.
Future<void> pump([int turns = 3]) async {
  for (var i = 0; i < turns; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

// ---------------------------------------------------------------- values

bool _same(Object? a, Object? b) {
  if (a is num && b is num) return a == b;
  if (a is Map && b is Map) {
    if (a.length != b.length) return false;
    for (final key in b.keys) {
      if (!a.containsKey(key) || !_same(a[key], b[key])) return false;
    }
    return true;
  }
  if (a is Set && b is Set) {
    if (a.length != b.length) return false;
    return b.every((x) => a.contains(x) || a.any((y) => _same(y, x)));
  }
  if (a is Iterable && b is Iterable && a is! Set && b is! Set) {
    final x = a.toList();
    final y = b.toList();
    if (x.length != y.length) return false;
    for (var i = 0; i < x.length; i++) {
      if (!_same(x[i], y[i])) return false;
    }
    return true;
  }
  return a == b;
}

/// A value the way Dart code writes it: strings quoted, lists and maps by their items.
String show(Object? value) {
  final text = _show(value, 0);
  return text.length > 300 ? '${text.substring(0, 300)}…' : text;
}

String _show(Object? v, int depth) {
  if (v is String) return "'${v.replaceAll('\n', r'\n')}'";
  if (depth > 6) return '…';
  if (v is Map) {
    return '{${v.entries.map((e) => '${_show(e.key, depth + 1)}: ${_show(e.value, depth + 1)}').join(', ')}}';
  }
  if (v is Set) return '{${v.map((x) => _show(x, depth + 1)).join(', ')}}';
  if (v is Iterable) return '[${v.map((x) => _show(x, depth + 1)).join(', ')}]';
  return '$v';
}

String _typeName(Object? value) {
  if (value == null) return 'null';
  final name = '${value.runtimeType}';
  return name.startsWith('_') ? name.substring(1) : name;
}

String _describe(Object error) {
  final type = _typeName(error);
  final text = '$error';
  return text.startsWith(type) ? text : '$type: $text';
}

// ---------------------------------------------------------------- virtual time

/// Runs `body` with virtual time: timers and microtasks made inside wait
/// until `time.elapse(...)` or `time.flushMicrotasks()`, so a check of
/// "after 300 ms" takes no real time. `body` is not async: start the work,
/// keep what it gives you, then move the time.
///
/// One limit, the same as package:fake_async has: a Future that was made
/// outside this zone completes on the real event loop. Dart's own "already
/// done" Future is one (a stream subscription's `cancel()` returns it), so the
/// done event of a stream whose controller has an `onCancel` (Stream.periodic,
/// `take`) arrives in real time. To check that, use [fakeAsyncSettled].
T fakeAsync<T>(T Function(FakeTime time) body) {
  final time = FakeTime._();
  final result = time._zone.run(() => body(time));
  time.flushMicrotasks();
  return result;
}

/// [fakeAsync], and then the work that left for the real event loop is let
/// finish: a few real turns, with the virtual microtasks run between them.
/// No virtual time passes meanwhile, so a timer that is still waiting stays
/// waiting. Await it in an async check, then look at what a stream's `onDone`
/// set.
Future<T> fakeAsyncSettled<T>(T Function(FakeTime time) body) async {
  final time = FakeTime._();
  final result = time._zone.run(() => body(time));
  for (var turn = 0; turn < 5; turn++) {
    time.flushMicrotasks();
    await Future<void>.delayed(Duration.zero);
  }
  time.flushMicrotasks();
  return result;
}

final class FakeTime {
  FakeTime._() {
    _zone = Zone.current.fork(
      specification: ZoneSpecification(
        createTimer: (_, __, ___, duration, f) =>
            _FakeTimer(this, duration, f, null),
        createPeriodicTimer: (_, __, ___, duration, f) =>
            _FakeTimer(this, duration, null, f),
        scheduleMicrotask: (_, __, ___, f) => _microtasks.add(f),
      ),
    );
  }

  late final Zone _zone;
  final _timers = <_FakeTimer>[];
  final _microtasks = Queue<void Function()>();
  final DateTime _start = DateTime.utc(2026, 1, 5, 9);
  Duration _elapsed = Duration.zero;
  int _ids = 0;

  /// How much virtual time has passed.
  Duration get elapsed => _elapsed;

  /// A clock that moves with the virtual time, to hand to code that takes one.
  DateTime get now => _start.add(_elapsed);

  /// Timers that are still waiting.
  int get pendingTimers => _timers.length;

  /// Runs every waiting microtask (the code after an `await`, `then` callbacks).
  void flushMicrotasks() {
    var ran = 0;
    while (_microtasks.isNotEmpty) {
      if (++ran > 100000) {
        fail(
          'More than 100,000 microtasks ran in a row. Does a microtask keep scheduling itself?',
        );
      }
      _microtasks.removeFirst()();
    }
  }

  /// Moves the time forward, firing each timer when its time comes.
  void elapse(Duration duration) {
    if (duration.isNegative)
      throw ArgumentError('elapse needs a duration of zero or more.');
    final target = _elapsed + duration;
    flushMicrotasks();
    var fired = 0;
    while (true) {
      _FakeTimer? next;
      for (final t in _timers) {
        if (t._due > target) continue;
        if (next == null ||
            t._due < next._due ||
            (t._due == next._due && t._id < next._id)) {
          next = t;
        }
      }
      if (next == null) break;
      if (++fired > 100000) {
        fail(
          'More than 100,000 timers fired. Does a timer start itself again with no delay?',
        );
      }
      if (next._due > _elapsed) _elapsed = next._due;
      next._fire();
      flushMicrotasks();
    }
    _elapsed = target;
  }
}

class _FakeTimer implements Timer {
  _FakeTimer(this._time, Duration duration, this._once, this._periodic)
    : _duration = duration.isNegative ? Duration.zero : duration,
      _id = _time._ids++ {
    _due = _time._elapsed + _duration;
    _time._timers.add(this);
  }

  final FakeTime _time;
  final Duration _duration;
  final void Function()? _once;
  final void Function(Timer)? _periodic;
  final int _id;
  late Duration _due;
  int _tick = 0;

  @override
  bool get isActive => _time._timers.contains(this);

  @override
  int get tick => _tick;

  @override
  void cancel() => _time._timers.remove(this);

  void _fire() {
    _tick++;
    final periodic = _periodic;
    if (periodic != null) {
      _due += _duration;
      periodic(this);
    } else {
      _time._timers.remove(this);
      _once?.call();
    }
  }
}

// ---------------------------------------------------------------- the runner

String _mark = '@@LAB@@';

void _emit(Map<String, Object?> event) {
  // Plain ASCII, so the line survives whatever encoding the pipe has.
  final json = jsonEncode(event);
  final out = StringBuffer(_mark);
  for (final unit in json.codeUnits) {
    if (unit < 0x80) {
      out.writeCharCode(unit);
    } else {
      out.write('\\u${unit.toRadixString(16).padLeft(4, '0')}');
    }
  }
  stdout.writeln(out.toString());
}

/// "main.dart:12" in a stack trace or a message is the learner's line 12.
int? _lineOf(String text) {
  final m = RegExp(r'main\.dart:(\d+)').firstMatch(text);
  return m == null ? null : int.parse(m.group(1)!);
}

Map<String, Object?> _failure(Object error, StackTrace stack) {
  if (error is CheckFailure) {
    return {
      'ok': false,
      'message': error.message,
      if (error.expected != null) 'expected': error.expected,
      if (error.got != null) 'got': error.got,
    };
  }
  final line = _lineOf('$stack');
  return {
    'ok': false,
    'message':
        'Your code threw ${_describe(error)}${line == null ? '' : ' (your code, line $line)'}',
    'threw': _typeName(error),
  };
}

Future<Map<String, Object?>> _runOne(_Check c, Duration limit) {
  final done = Completer<Map<String, Object?>>();
  final logs = <String>[];
  void finish(Map<String, Object?> outcome) {
    if (!done.isCompleted) done.complete(outcome);
  }

  runZonedGuarded(
    () async {
      await c.body();
      // One more turn, so an error in work the code did not wait for still lands on this check.
      await Future<void>.delayed(Duration.zero);
      finish({'ok': true});
    },
    (error, stack) => finish(_failure(error, stack)),
    zoneValues: {#labLogs: logs},
    zoneSpecification: ZoneSpecification(
      print: (_, __, ___, line) {
        if (logs.length < 500) logs.add(line);
        _emit({'t': 'log', 'text': line});
      },
    ),
  );
  final seconds = (limit.inMilliseconds / 1000).toStringAsFixed(
    limit.inMilliseconds % 1000 == 0 ? 0 : 1,
  );
  return done.future.timeout(
    limit,
    onTimeout: () => {
      'ok': false,
      'message':
          'This check did not finish in $seconds seconds. Is there a Future that never completes, or a stream that is never closed?',
      'timedOut': true,
    },
  );
}

/// No network for the code under check: sockets, servers and HttpClient are refused.
base class _NoSockets extends IOOverrides {
  static Never _refuse() =>
      throw UnsupportedError('The network is switched off while checks run.');

  @override
  Future<Socket> socketConnect(
    dynamic host,
    int port, {
    dynamic sourceAddress,
    int sourcePort = 0,
    Duration? timeout,
  }) => _refuse();

  @override
  Future<ConnectionTask<Socket>> socketStartConnect(
    dynamic host,
    int port, {
    dynamic sourceAddress,
    int sourcePort = 0,
  }) => _refuse();

  @override
  Future<ServerSocket> serverSocketBind(
    dynamic address,
    int port, {
    int backlog = 0,
    bool v6Only = false,
    bool shared = false,
  }) => _refuse();
}

final class _NoHttp extends HttpOverrides {
  @override
  HttpClient createHttpClient(SecurityContext? context) =>
      throw UnsupportedError('The network is switched off while checks run.');
}

/// Runs the step's checks one after another and reports each.
/// `args`: the run's marker id, then the time limit of one check in ms.
Future<void> runChecks(void Function() register, List<String> args) async {
  if (args.isNotEmpty) _mark = '@@LAB:${args[0]}@@';
  final limitMs = args.length > 1 ? int.tryParse(args[1]) ?? 4000 : 4000;
  IOOverrides.global = _NoSockets();
  HttpOverrides.global = _NoHttp();
  try {
    register();
  } catch (e, st) {
    _emit({
      't': 'error',
      'message': 'The checks did not load: ${_describe(e)}\n$st',
    });
    await stdout.flush();
    exit(0);
  }
  _emit({
    't': 'plan',
    'labels': [for (final c in _checks) c.label],
  });
  for (var i = 0; i < _checks.length; i++) {
    final c = _checks[i];
    final limit = c.timeout ?? Duration(milliseconds: limitMs);
    _emit({'t': 'start', 'i': i, 'limitMs': limit.inMilliseconds});
    final watch = Stopwatch()..start();
    final outcome = await _runOne(c, limit);
    _emit({'t': 'end', 'i': i, 'ms': watch.elapsedMilliseconds, ...outcome});
  }
  _emit({'t': 'done'});
  await stdout.flush();
  // Timers or open ports the code left behind must not keep the process alive.
  exit(0);
}
