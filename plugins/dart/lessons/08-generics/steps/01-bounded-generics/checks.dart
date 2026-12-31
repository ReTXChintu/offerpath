import 'lab.dart';
import 'main.dart';

void checks() {
  check('push and pop: last in, first out', () {
    final stack = Stack<int>();
    stack.push(1);
    stack.push(2);
    stack.push(3);
    expect(stack.length, 3, 'length after three pushes');
    expect([stack.pop(), stack.pop(), stack.pop()], [3, 2, 1], 'Three pops');
    expect(stack.isEmpty, true, 'isEmpty after popping everything');
  });
  check('peek shows the top item and leaves it there', () {
    final stack = Stack<String>();
    expect(stack.peek, null, 'peek on an empty stack');
    stack.push('a');
    stack.push('b');
    expect(stack.peek, 'b', 'peek after pushing a and b');
    expect(stack.length, 2, 'length after peek');
  });
  check('pop on an empty stack throws a StateError', () {
    expectThrows<StateError>(
      () => Stack<int>().pop(),
      'pop() on an empty stack',
    );
  });
  check('The item type is kept: a Stack<String> gives Strings', () {
    final stack = Stack<String>()..push('dart');
    final String top = stack.pop();
    expect(top.toUpperCase(), 'DART', 'The popped item, in upper case');
    ensure(
      stack is! Stack<int>,
      'A Stack<String> is not a Stack<int>: generics are kept at run time.',
    );
  });
  check('largest of ints, doubles and Strings', () {
    expect(largest([3, 9, 2]), 9, 'largest([3, 9, 2])');
    expect(largest([2.5, -1.0]), 2.5, 'largest([2.5, -1.0])');
    expect(
      largest(['pear', 'apple', 'zebra', 'mango']),
      'zebra',
      "largest(['pear', 'apple', 'zebra', 'mango'])",
    );
  });
  check('largest of nothing is null, and of one item that item', () {
    expect(largest(<int>[]), null, 'largest(<int>[])');
    expect(largest([7]), 7, 'largest([7])');
  });
  check('largest works for any Comparable, such as DateTime', () {
    final dates = [
      DateTime(2024, 5, 1),
      DateTime(2026, 1, 1),
      DateTime(2025, 3, 9),
    ];
    expect(largest(dates), DateTime(2026, 1, 1), 'largest of three dates');
  });
}
