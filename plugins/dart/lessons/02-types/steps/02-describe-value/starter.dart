// `dynamic` lets everything compile, and fails at run time.
// Take Object? instead, and test the type with `is`.

String describe(dynamic value) {
  return 'text of ${value.length} chars';
}

int toInt(dynamic value) {
  return value.round();
}
