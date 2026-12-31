import 'dart:async';

void plan(void Function(String) log) {
  log('now');
  scheduleMicrotask(() => log('micro'));
  Timer.run(() => log('event'));
}
