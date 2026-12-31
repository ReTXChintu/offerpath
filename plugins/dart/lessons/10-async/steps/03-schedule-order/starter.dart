import 'dart:async';

void plan(void Function(String) log) {
  Future(() => log('now'));
  log('micro');
  scheduleMicrotask(() => log('event'));
}
