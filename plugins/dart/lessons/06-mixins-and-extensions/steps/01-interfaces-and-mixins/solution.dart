abstract interface class Storage {
  String? read(String key);
  void write(String key, String value);
}

class MemoryStorage implements Storage {
  final Map<String, String> _values = {};

  @override
  String? read(String key) => _values[key];

  @override
  void write(String key, String value) {
    _values[key] = value;
  }
}

mixin Logged on Storage {
  final List<String> log = [];

  @override
  void write(String key, String value) {
    log.add('write $key');
    super.write(key, value);
  }
}

/// A MemoryStorage that also logs every write.
class LoggedMemoryStorage extends MemoryStorage with Logged {}
