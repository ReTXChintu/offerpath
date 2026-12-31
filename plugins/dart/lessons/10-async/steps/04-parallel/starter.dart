typedef Fetch = Future<String> Function(String id);

Future<Map<String, String>> fetchAll(List<String> ids, Fetch fetch) async {
  final result = <String, String>{};
  for (final id in ids) {
    // Each fetch waits for the one before it.
    result[id] = await fetch(id);
  }
  return result;
}
