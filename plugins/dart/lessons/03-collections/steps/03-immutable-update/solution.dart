List<String> addTodo(List<String> todos, String todo) {
  return List.unmodifiable([...todos, todo]);
}

List<String> removeTodo(List<String> todos, String todo) {
  return List.unmodifiable(todos.where((t) => t != todo));
}

List<String> sortedTodos(List<String> todos) {
  final copy = [...todos]
    ..sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
  return List.unmodifiable(copy);
}
