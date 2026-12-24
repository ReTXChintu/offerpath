function plan(log) {
  log('now');
  queueMicrotask(() => log('micro'));
  setTimeout(() => log('macro'), 0);
}
