extension StringX on String {
  String get capitalized => this;

  String truncate(int max) => this;
}

extension NullableStringX on String? {
  bool get isBlank => false;
}

extension ListX<T> on List<T> {
  List<List<T>> chunked(int size) => [this];
}
