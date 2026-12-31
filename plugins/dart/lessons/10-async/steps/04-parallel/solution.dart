typedef Fetch = Future<String> Function(String id);

Future<Map<String, String>> fetchAll(List<String> ids, Fetch fetch) async {
  final values = await Future.wait(ids.map(fetch));
  return {for (var i = 0; i < ids.length; i++) ids[i]: values[i]};
}
