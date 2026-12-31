import 'lab.dart';
import 'main.dart';

void checks() {
  check('minMax([3, 9, 1]) is (min: 1, max: 9)', () {
    expect(minMax([3, 9, 1]), (min: 1, max: 9), 'minMax([3, 9, 1])');
  });
  check('minMax works for one number and for negatives', () {
    expect(minMax([5]), (min: 5, max: 5), 'minMax([5])');
    expect(minMax([-2, -7, 0]), (min: -7, max: 0), 'minMax([-2, -7, 0])');
  });
  check('minMax of an empty list throws an ArgumentError', () {
    expectThrows<ArgumentError>(() => minMax([]), 'minMax([])');
  });
  check("parseEntry('dart: 3') is ('dart', 3)", () {
    expect(parseEntry('dart: 3'), ('dart', 3), "parseEntry('dart: 3')");
    expect(parseEntry('  flutter :12 '), (
      'flutter',
      12,
    ), "parseEntry('  flutter :12 ')");
  });
  check('The fields of the record are typed', () {
    final (name, count) = parseEntry('streams: 4');
    expect(name.toUpperCase(), 'STREAMS', 'The name, in upper case');
    expect(count + 1, 5, 'The count plus one');
  });
  check('parseEntry throws a FormatException for a bad line', () {
    for (final bad in ['dart 3', 'dart: three', ': 3', 'a:b: 2', '']) {
      expectThrows<FormatException>(
        () => parseEntry(bad),
        "parseEntry('$bad')",
      );
    }
  });
  check("rangeText([3, 9, 1]) is '1..9'", () {
    expect(rangeText([3, 9, 1]), '1..9', 'rangeText([3, 9, 1])');
    expect(rangeText([4]), '4..4', 'rangeText([4])');
  });
}
