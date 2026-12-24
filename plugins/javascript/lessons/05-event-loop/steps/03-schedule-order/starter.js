function plan(log) {
  setTimeout(() => log('now'), 0);
  log('micro');
  queueMicrotask(() => log('macro'));
}
