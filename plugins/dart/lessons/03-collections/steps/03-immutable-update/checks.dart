import 'lab.dart';
import 'main.dart';

void frozen(List<String> list, String what) {
  expectThrows<UnsupportedError>(
    () => list.add('x'),
    'Adding to the list from $what',
  );
}

void checks() {
  check('addTodo returns the todos with the new one at the end', () {
    expect(addTodo(['a', 'b'], 'c'), [
      'a',
      'b',
      'c',
    ], "addTodo(['a', 'b'], 'c')");
  });
  check('addTodo leaves the list it was given alone', () {
    final todos = ['a', 'b'];
    final result = addTodo(todos, 'c');
    expect(todos, ['a', 'b'], 'The original list after addTodo');
    ensure(
      !identical(result, todos),
      'addTodo returned the same list object it was given. Build a new list.',
    );
  });
  check('removeTodo returns the todos without that one', () {
    final todos = ['a', 'b', 'c'];
    expect(removeTodo(todos, 'b'), [
      'a',
      'c',
    ], "removeTodo(['a', 'b', 'c'], 'b')");
    expect(todos, ['a', 'b', 'c'], 'The original list after removeTodo');
    expect(removeTodo(todos, 'zzz'), [
      'a',
      'b',
      'c',
    ], 'Removing a todo that is not there');
  });
  check('sortedTodos sorts a copy, ignoring upper and lower case', () {
    final todos = ['pay rent', 'Buy milk', 'call Asha'];
    expect(sortedTodos(todos), [
      'Buy milk',
      'call Asha',
      'pay rent',
    ], 'sortedTodos');
    expect(todos, [
      'pay rent',
      'Buy milk',
      'call Asha',
    ], 'The original list after sortedTodos');
  });
  check('Every returned list refuses changes', () {
    frozen(addTodo(['a'], 'b'), 'addTodo');
    frozen(removeTodo(['a', 'b'], 'a'), 'removeTodo');
    frozen(sortedTodos(['b', 'a']), 'sortedTodos');
  });
  check('A list that can not be changed is accepted as input', () {
    expect(addTodo(const ['a'], 'b'), ['a', 'b'], "addTodo(const ['a'], 'b')");
    expect(sortedTodos(const ['b', 'a']), [
      'a',
      'b',
    ], "sortedTodos(const ['b', 'a'])");
  });
}
