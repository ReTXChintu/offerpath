Map<String, int> countTags(List<String> tags) {
  final counts = <String, int>{};
  for (final tag in tags) {
    counts[tag] = counts[tag]! + 1;
  }
  return counts;
}

List<String> topTags(Map<String, int> counts, int n) {
  // TODO: highest count first, then alphabetical.
  return counts.keys.take(n).toList();
}
