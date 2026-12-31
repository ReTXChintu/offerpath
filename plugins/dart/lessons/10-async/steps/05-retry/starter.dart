Future<T> retry<T>(
  Future<T> Function() action, {
  int attempts = 3,
  Duration delay = const Duration(milliseconds: 200),
  bool Function(Object error)? retryIf,
}) async {
  for (var attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await action();
    } catch (error) {
      // TODO: give up at once when retryIf says no, or when this was the last try.
      // TODO: otherwise wait before the next try, twice as long each time.
    }
  }
  throw StateError('retry failed');
}
