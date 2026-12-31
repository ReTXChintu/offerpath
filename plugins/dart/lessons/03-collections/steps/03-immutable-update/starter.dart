// Each function changes the list it was given. Return a new list instead,
// one that can't be changed.

List<String> addTodo(List<String> todos, String todo) {
  todos.add(todo);
  return todos;
}

List<String> removeTodo(List<String> todos, String todo) {
  todos.remove(todo);
  return todos;
}

List<String> sortedTodos(List<String> todos) {
  todos.sort();
  return todos;
}
