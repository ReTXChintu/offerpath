import 'lab.dart';
import 'main.dart';

void checks() {
  check("null is 'nothing'", () {
    expect(describe(null), 'nothing', 'describe(null)');
  });
  check('Numbers say their type', () {
    expect(describe(42), 'int 42', 'describe(42)');
    expect(describe(2.5), 'double 2.5', 'describe(2.5)');
  });
  check("A bool is 'yes' or 'no'", () {
    expect(describe(true), 'yes', 'describe(true)');
    expect(describe(false), 'no', 'describe(false)');
  });
  check('Text and lists give their length', () {
    expect(describe('hello'), 'text of 5 chars', "describe('hello')");
    expect(describe([1, 2, 3]), 'list of 3', 'describe([1, 2, 3])');
    expect(describe(<String>[]), 'list of 0', 'describe(<String>[])');
  });
  check("Anything else is 'something else'", () {
    expect(describe({'a': 1}), 'something else', "describe({'a': 1})");
    expect(
      describe(DateTime(2026)),
      'something else',
      'describe(DateTime(2026))',
    );
  });
  check('toInt keeps an int and rounds a double', () {
    expect(toInt(7), 7, 'toInt(7)');
    expect(toInt(2.5), 3, 'toInt(2.5)');
    expect(toInt(2.4), 2, 'toInt(2.4)');
  });
  check('toInt parses text, and gives 0 for what is not a number', () {
    expect(toInt('12'), 12, "toInt('12')");
    expect(toInt(' 12 '), 12, "toInt(' 12 ')");
    expect(toInt('twelve'), 0, "toInt('twelve')");
    expect(toInt(null), 0, 'toInt(null)');
    expect(toInt([1]), 0, 'toInt([1])');
  });
}
