// Make both functions safe for null, without using `!`.

String displayName(String? first, String? last) {
  return '${first!.trim()} ${last!.trim()}';
}

int nameLength(String? name) {
  return name!.trim().length;
}
