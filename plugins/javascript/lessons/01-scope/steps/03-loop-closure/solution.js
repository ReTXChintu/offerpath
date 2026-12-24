function scheduleAll(n, report) {
  for (let i = 0; i < n; i++) {
    setTimeout(() => report(i), 0);
  }
}
