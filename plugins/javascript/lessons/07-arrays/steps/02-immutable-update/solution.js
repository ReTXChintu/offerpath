function toggleTodo(state, id) {
  return {
    ...state,
    todos: state.todos.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
  };
}

function sortedByTitle(todos) {
  return todos.toSorted((a, b) => a.title.localeCompare(b.title));
}
