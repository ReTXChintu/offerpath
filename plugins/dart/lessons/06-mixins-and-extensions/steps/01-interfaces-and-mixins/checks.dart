import 'lab.dart';
import 'main.dart';

void checks() {
  check('MemoryStorage gives back what was written', () {
    final Storage storage = MemoryStorage();
    storage.write('theme', 'dark');
    expect(
      storage.read('theme'),
      'dark',
      "read('theme') after write('theme', 'dark')",
    );
  });
  check('A key that was never written reads as null', () {
    expect(MemoryStorage().read('missing'), null, "read('missing')");
  });
  check('A second write replaces the first', () {
    final storage = MemoryStorage();
    storage.write('theme', 'dark');
    storage.write('theme', 'light');
    expect(storage.read('theme'), 'light', "read('theme') after two writes");
  });
  check('Two storages do not share their values', () {
    final a = MemoryStorage();
    final b = MemoryStorage();
    a.write('k', '1');
    expect(b.read('k'), null, "read('k') on another MemoryStorage");
  });
  check('The mixin logs each write, in order', () {
    final storage = LoggedMemoryStorage();
    storage.write('theme', 'dark');
    storage.write('lang', 'en');
    expect(storage.log, ['write theme', 'write lang'], 'log after two writes');
  });
  check('The logged storage still stores: the mixin passes the write on', () {
    final storage = LoggedMemoryStorage();
    storage.write('theme', 'dark');
    expect(
      storage.read('theme'),
      'dark',
      "read('theme') on LoggedMemoryStorage",
    );
  });
  check('Reading is not logged, and each object has its own log', () {
    final a = LoggedMemoryStorage();
    final b = LoggedMemoryStorage();
    a.write('k', '1');
    a.read('k');
    expect(a.log, ['write k'], 'The log of the first storage');
    expect(b.log, <String>[], 'The log of the second storage');
  });
}
