String displayName(String? first, String? last) {
  final parts = [first, last]
      .map((name) => name?.trim() ?? '')
      .where((name) => name.isNotEmpty)
      .toList();
  return parts.isEmpty ? 'Anonymous' : parts.join(' ');
}

int nameLength(String? name) {
  return name?.trim().length ?? 0;
}
