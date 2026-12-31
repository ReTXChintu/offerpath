class ConfigException implements Exception {
  ConfigException(this.key, this.reason);

  final String key;
  final String reason;

  @override
  String toString() => 'ConfigException: $key $reason';
}

int readPort(Map<String, String> env) {
  final text = env['PORT'];
  if (text == null) return 8080;
  final int port;
  try {
    port = int.parse(text.trim());
  } on FormatException {
    throw ConfigException('PORT', 'must be a number');
  }
  if (port < 1 || port > 65535) {
    throw ConfigException('PORT', 'must be between 1 and 65535');
  }
  return port;
}

T guarded<T>(
  T Function() body, {
  required T fallback,
  required void Function() onDone,
}) {
  try {
    return body();
  } on ConfigException {
    return fallback;
  } finally {
    onDone();
  }
}
