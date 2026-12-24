function scheduleAll(n, report) {
  for (var i = 0; i < n; i++) {
    setTimeout(() => report(i), 0);
  }
}
