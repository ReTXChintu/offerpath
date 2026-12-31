sealed class Result<T> {
  const Result();

  /// Ok(f(value)) for an Ok. An Err stays an Err with the same message.
  Result<R> map<R>(R Function(T value) f) {
    return switch (this) {
      Ok(:final value) => Ok(f(value)),
      Err(:final message) => Err(message),
    };
  }

  /// The value of an Ok, or `fallback` for an Err.
  T getOrElse(T fallback) {
    return switch (this) {
      Ok(:final value) => value,
      Err() => fallback,
    };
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
  final age = int.tryParse(text.trim());
  if (age == null) return const Err('not a number');
  if (age < 0 || age > 150) return const Err('out of range');
  return Ok(age);
}
