class ConfigException implements Exception {
  ConfigException(this.key, this.reason);

  final String key;
  final String reason;

  @override
  String toString() => 'ConfigException: $key $reason';
}

int readPort(Map<String, String> env) {
  // Crashes with a null check when PORT is missing, and with a
  // FormatException when it is not a number.
  return int.parse(env['PORT']!);
}

T guarded<T>(
  T Function() body, {
  required T fallback,
  required void Function() onDone,
}) {
  try {
    final result = body();
    onDone();
    return result;
  } catch (e) {
    // Catches everything, bugs included, and forgets onDone.
    return fallback;
  }
}
