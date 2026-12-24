function toggleTodo(state, id) {
  const todo = state.todos.find((t) => t.id === id);
  if (todo) todo.done = !todo.done;
  return state;
}

function sortedByTitle(todos) {
  return todos.sort((a, b) => a.title.localeCompare(b.title));
}
