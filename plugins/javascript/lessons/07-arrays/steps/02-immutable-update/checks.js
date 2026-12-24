export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['toggleTodo', 'sortedByTitle']);
  if (!mod) return;
  const state = {
    filter: 'all',
    todos: [
      { id: 1, title: 'Write tests', done: false },
      { id: 2, title: 'Deploy', done: true },
      { id: 3, title: 'Review PR', done: false },
    ],
  };
  const before = structuredClone(state);
  const next = mod.toggleTodo(state, 1);
  t.ok(same(state, before), 'The old state is not changed', 'The old state changed. Make new objects instead of assigning to the old ones.');
  t.ok(next !== state && next.todos !== state.todos, 'A new state and a new todos array', 'toggleTodo returned the same state or the same todos array, so React would not see a change.');
  eq(t, next && next.todos && next.todos.map((x) => x.done), [true, true, false], 'Todo 1 is now done');
  t.ok(next && next.todos && next.todos[1] === state.todos[1] && next.todos[2] === state.todos[2], 'Unchanged todos keep their reference', 'The todos you did not change are new objects. Reuse them, so memoized items can skip rendering.');
  eq(t, next && next.filter, 'all', 'Other state keys are kept');
  const same3 = mod.toggleTodo(state, 99);
  eq(t, same3.todos, state.todos, 'An unknown id changes nothing');
  const list = [{ title: 'b' }, { title: 'c' }, { title: 'a' }];
  const sorted = mod.sortedByTitle(list);
  eq(t, sorted.map((x) => x.title), ['a', 'b', 'c'], 'sortedByTitle sorts A to Z');
  eq(t, list.map((x) => x.title), ['b', 'c', 'a'], 'The input keeps its order', 'The input array was sorted too: sort works in place. Use the method that returns a sorted copy.');
}
