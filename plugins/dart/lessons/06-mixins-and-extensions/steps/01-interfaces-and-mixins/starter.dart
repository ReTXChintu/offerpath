abstract interface class Storage {
  String? read(String key);
  void write(String key, String value);
}

class MemoryStorage implements Storage {
  // TODO: keep the values in a Map.

  @override
  String? read(String key) => null;

  @override
  void write(String key, String value) {}
}

mixin Logged on Storage {
  final List<String> log = [];

  // TODO: override write: add 'write <key>' to the log, then do the real write.
}

/// A MemoryStorage that also logs every write.
class LoggedMemoryStorage extends MemoryStorage with Logged {}
