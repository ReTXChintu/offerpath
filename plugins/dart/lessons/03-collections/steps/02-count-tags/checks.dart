import 'lab.dart';
import 'main.dart';

void checks() {
  check('Counts each tag', () {
    expect(countTags(['dart', 'flutter', 'dart']), {
      'dart': 2,
      'flutter': 1,
    }, "countTags(['dart', 'flutter', 'dart'])");
  });
  check('Tags are trimmed and compared in lower case', () {
    expect(countTags([' Dart', 'dart', 'DART ', 'Flutter']), {
      'dart': 3,
      'flutter': 1,
    }, "countTags([' Dart', 'dart', 'DART ', 'Flutter'])");
  });
  check('Blank tags are skipped, and no tags give an empty map', () {
    expect(countTags(['', '  ', 'async']), {
      'async': 1,
    }, "countTags(['', '  ', 'async'])");
    expect(countTags([]), <String, int>{}, 'countTags([])');
  });
  check('topTags: highest count first', () {
    expect(topTags({'dart': 2, 'flutter': 5, 'async': 1}, 2), [
      'flutter',
      'dart',
    ], "topTags({'dart': 2, 'flutter': 5, 'async': 1}, 2)");
  });
  check('topTags: the same count goes in alphabetical order', () {
    expect(topTags({'streams': 2, 'flutter': 5, 'async': 2, 'dart': 2}, 3), [
      'flutter',
      'async',
      'dart',
    ], "topTags({'streams': 2, 'flutter': 5, 'async': 2, 'dart': 2}, 3)");
  });
  check(
    'topTags: fewer tags than n gives them all, and counts is not changed',
    () {
      final counts = {'b': 1, 'a': 1};
      expect(topTags(counts, 5), ['a', 'b'], "topTags({'b': 1, 'a': 1}, 5)");
      expect(counts.keys.toList(), [
        'b',
        'a',
      ], 'The keys of counts, in their own order, after topTags');
    },
  );
}
