Map<String, int> countTags(List<String> tags) {
  final counts = <String, int>{};
  for (final raw in tags) {
    final tag = raw.trim().toLowerCase();
    if (tag.isEmpty) continue;
    counts.update(tag, (n) => n + 1, ifAbsent: () => 1);
  }
  return counts;
}

List<String> topTags(Map<String, int> counts, int n) {
  final entries = counts.entries.toList()
    ..sort((a, b) {
      final byCount = b.value.compareTo(a.value);
      return byCount != 0 ? byCount : a.key.compareTo(b.key);
    });
  return entries.take(n).map((entry) => entry.key).toList();
}
