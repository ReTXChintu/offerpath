import 'dart:async';

import 'lab.dart';
import 'main.dart';

const ms = Duration(milliseconds: 1);

String text(SearchState state) => switch (state) {
  SearchIdle() => 'idle',
  SearchLoading(:final query) => 'loading $query',
  SearchResults(:final query, :final items) => 'results $query ${items.length}',
  SearchFailed(:final query) => 'failed $query',
};

/// A controller with a fake server: it notes each query, answers after the
/// query's latency (100 ms unless given), and fails for the query 'boom'.
({SearchController controller, List<String> calls, List<String> seen}) bench({
  Map<String, int> latency = const {},
}) {
  final calls = <String>[];
  Future<List<String>> search(String query) async {
    calls.add(query);
    await Future<void>.delayed(ms * (latency[query] ?? 100));
    if (query == 'boom') throw StateError('server down');
    return ['$query 1', '$query 2'];
  }

  final controller = SearchController(search);
  final seen = <String>[];
  controller.states.listen((state) => seen.add(text(state)));
  return (controller: controller, calls: calls, seen: seen);
}

void checks() {
  check('It starts idle', () {
    fakeAsync((time) {
      final (:controller, :calls, :seen) = bench();
      expect(text(controller.state), 'idle', 'The state before any typing');
      time.elapse(ms * 1000);
      expect(calls, <String>[], 'Searches before any typing');
      ensure(
        seen.every((s) => s == 'idle'),
        'No state other than idle should be emitted before typing. Got $seen.',
      );
    });
  });
  check(
    'Typing fast searches once, for the last text, 300 ms after the last key',
    () {
      fakeAsync((time) {
        final (:controller, :calls, :seen) = bench();
        for (final typed in ['d', 'da', 'dar', 'dart']) {
          controller.onQueryChanged(typed);
          time.elapse(ms * 100);
        }
        time.elapse(ms * 199);
        expect(calls, <String>[], 'Searches 299 ms after the last key');
        time.elapse(ms);
        expect(calls, ['dart'], 'Searches 300 ms after the last key');
        expect(
          text(controller.state),
          'loading dart',
          'The state while the search runs',
        );
        time.elapse(ms * 100);
        expect(
          text(controller.state),
          'results dart 2',
          'The state when the answer has come',
        );
        expect(seen.where((s) => s != 'idle').toList(), [
          'loading dart',
          'results dart 2',
        ], 'The states sent on the stream (idle left out)');
      });
    },
  );
  check('Text shorter than 2 characters goes back to idle and drops the waiting search', () {
    fakeAsync((time) {
      final (:controller, :calls, :seen) = bench();
      controller.onQueryChanged('dart');
      time.elapse(ms * 100);
      controller.onQueryChanged('d');
      expect(
        text(controller.state),
        'idle',
        "The state right after typing 'd'",
      );
      time.elapse(ms * 1000);
      expect(calls, <String>[], 'Searches after the text became too short');
      controller.onQueryChanged('dart');
      time.elapse(ms * 400);
      expect(
        text(controller.state),
        'results dart 2',
        "The state after typing 'dart' again",
      );
      controller.onQueryChanged('   ');
      time.flushMicrotasks();
      expect(
        text(controller.state),
        'idle',
        'The state after the text was cleared',
      );
      expect(seen.last, 'idle', 'The last state sent on the stream');
    });
  });
  check(
    'The text is trimmed, and the same query is not searched twice in a row',
    () {
      fakeAsync((time) {
        final (:controller, :calls, :seen) = bench();
        controller.onQueryChanged('  dart ');
        time.elapse(ms * 400);
        expect(calls, ['dart'], "Searches after typing '  dart '");
        controller.onQueryChanged('dart  ');
        time.elapse(ms * 400);
        expect(calls, ['dart'], "Searches after typing 'dart  ' next");
        expect(
          text(controller.state),
          'results dart 2',
          'The state at the end',
        );
        expect(
          seen.where((s) => s.startsWith('loading')).length,
          1,
          'Loading states sent',
        );
      });
    },
  );
  check('A slow old answer never replaces a newer one', () {
    fakeAsync((time) {
      final (:controller, :calls, :seen) = bench(
        latency: {'dart': 1000, 'dartpad': 100},
      );
      controller.onQueryChanged('dart');
      time.elapse(ms * 400);
      controller.onQueryChanged('dartpad');
      time.elapse(ms * 400);
      expect(calls, ['dart', 'dartpad'], 'The searches that were started');
      expect(
        text(controller.state),
        'results dartpad 2',
        "The state when the answer for 'dartpad' has come",
      );
      time.elapse(ms * 2000);
      expect(
        text(controller.state),
        'results dartpad 2',
        "The state after the slow answer for 'dart' arrived too",
      );
      ensure(
        !seen.contains('results dart 2'),
        "The old answer for 'dart' was sent on the stream.",
      );
    });
  });
  check('An answer is dropped when the text was cleared meanwhile', () {
    fakeAsync((time) {
      final (:controller, calls: _, :seen) = bench(latency: {'dart': 1000});
      controller.onQueryChanged('dart');
      time.elapse(ms * 400);
      controller.onQueryChanged('');
      time.elapse(ms * 2000);
      expect(
        text(controller.state),
        'idle',
        'The state after the answer for the cleared text arrived',
      );
      ensure(
        !seen.contains('results dart 2'),
        'The answer for the cleared text was sent on the stream.',
      );
    });
  });
  check('A failed search becomes SearchFailed with the error as its message', () {
    fakeAsync((time) {
      final (:controller, calls: _, seen: _) = bench();
      controller.onQueryChanged('boom');
      time.elapse(ms * 400);
      final failed = expectType<SearchFailed>(
        controller.state,
        'The state after the search threw',
      );
      expect(failed.query, 'boom', 'The failed query');
      ensure(
        failed.message.contains('server down'),
        'The message should hold the error’s text. Got ${show(failed.message)}.',
      );
    });
  });
  check('delay and minLength can be set', () {
    fakeAsync((time) {
      final calls = <String>[];
      final controller = SearchController(
        (query) async {
          calls.add(query);
          return <String>[];
        },
        delay: ms * 50,
        minLength: 1,
      );
      controller.onQueryChanged('d');
      time.elapse(ms * 49);
      expect(calls, <String>[], 'Searches after 49 ms');
      time.elapse(ms);
      expect(calls, ['d'], 'Searches after 50 ms');
      expect(
        text(controller.state),
        'results d 0',
        'The state for an empty answer',
      );
    });
  });
  check('After dispose: the stream is closed', () async {
    var closed = false;
    await fakeAsyncSettled((time) {
      final (:controller, calls: _, seen: _) = bench();
      controller.states.listen((_) {}, onDone: () => closed = true);
      controller.dispose();
    });
    expect(closed, true, 'Whether the listeners were told the stream closed');
  });
  check(
    'After dispose: a late answer is ignored, and nothing more is searched',
    () {
      fakeAsync((time) {
        final (:controller, :calls, :seen) = bench(latency: {'dart': 1000});
        controller.onQueryChanged('dart');
        time.elapse(ms * 400);
        controller.onQueryChanged('flutter');
        controller.dispose();
        time.elapse(ms * 3000);
        expect(calls, ['dart'], 'Searches in the end');
        ensure(
          !seen.contains('results dart 2'),
          'An answer was sent on the stream after dispose.',
        );
        controller.onQueryChanged('streams');
        time.elapse(ms * 3000);
        expect(calls, [
          'dart',
        ], 'Searches after typing on a disposed controller');
      });
    },
  );
}
