extension StringX on String {
  String get capitalized =>
      isEmpty ? this : this[0].toUpperCase() + substring(1);

  String truncate(int max) => length <= max ? this : '${substring(0, max)}...';
}

extension NullableStringX on String? {
  bool get isBlank {
    final text = this;
    return text == null || text.trim().isEmpty;
  }
}

extension ListX<T> on List<T> {
  List<List<T>> chunked(int size) {
    if (size < 1) throw ArgumentError.value(size, 'size', 'must be at least 1');
    final chunks = <List<T>>[];
    for (var start = 0; start < length; start += size) {
      final end = start + size < length ? start + size : length;
      chunks.add(sublist(start, end));
    }
    return chunks;
  }
}
