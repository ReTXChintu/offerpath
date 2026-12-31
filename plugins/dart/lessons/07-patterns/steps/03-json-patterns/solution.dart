({String name, int age, List<String> tags})? parseUser(Object? json) {
  return switch (json) {
    {'name': String name, 'age': int age, 'tags': List tags} when name.isNotEmpty && age >= 0 => (
      name: name,
      age: age,
      tags: tags.whereType<String>().toList(),
    ),
    {'name': String name, 'age': int age} when name.isNotEmpty && age >= 0 => (
      name: name,
      age: age,
      tags: <String>[],
    ),
    _ => null,
  };
}

String describeEvent(Object? event) {
  return switch (event) {
    ['click', int x, int y] => 'click at $x,$y',
    ['key', String key] => 'key $key',
    {'type': 'scroll', 'dy': num dy} => dy < 0 ? 'scroll up' : 'scroll down',
    _ => 'unknown',
  };
}
