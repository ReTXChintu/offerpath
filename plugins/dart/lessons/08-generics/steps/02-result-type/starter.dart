sealed class Result<T> {
  const Result();

  /// Ok(f(value)) for an Ok. An Err stays an Err with the same message.
  Result<R> map<R>(R Function(T value) f) {
    throw UnimplementedError('map is not written yet');
  }

  /// The value of an Ok, or `fallback` for an Err.
  T getOrElse(T fallback) {
    return fallback;
  }
}

final class Ok<T> extends Result<T> {
  const Ok(this.value);
  final T value;
}

final class Err<T> extends Result<T> {
  const Err(this.message);
  final String message;
}

Result<int> parseAge(String text) {
  // TODO
  return const Err('not written yet');
}
