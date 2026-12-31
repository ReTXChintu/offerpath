({String name, int age, List<String> tags})? parseUser(Object? json) {
  // These casts throw on bad input. Match the shape with a pattern instead.
  final map = json as Map;
  return (
    name: map['name'] as String,
    age: map['age'] as int,
    tags: (map['tags'] as List).cast<String>(),
  );
}

String describeEvent(Object? event) {
  // TODO: a switch expression with list and map patterns.
  return 'unknown';
}
