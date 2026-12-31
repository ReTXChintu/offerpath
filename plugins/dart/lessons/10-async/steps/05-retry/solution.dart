Future<T> retry<T>(
  Future<T> Function() action, {
  int attempts = 3,
  Duration delay = const Duration(milliseconds: 200),
  bool Function(Object error)? retryIf,
}) async {
  var wait = delay;
  for (var attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      final wasLast = attempt >= attempts;
      final refused = retryIf != null && !retryIf(error);
      if (wasLast || refused) rethrow;
      await Future<void>.delayed(wait);
      wait *= 2;
    }
  }
}
