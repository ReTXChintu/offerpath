String describe(Object? value) {
  if (value == null) return 'nothing';
  if (value is int) return 'int $value';
  if (value is double) return 'double $value';
  if (value is bool) return value ? 'yes' : 'no';
  if (value is String) return 'text of ${value.length} chars';
  if (value is List) return 'list of ${value.length}';
  return 'something else';
}

int toInt(Object? value) {
  if (value is int) return value;
  if (value is double) return value.round();
  if (value is String) return int.tryParse(value.trim()) ?? 0;
  return 0;
}
