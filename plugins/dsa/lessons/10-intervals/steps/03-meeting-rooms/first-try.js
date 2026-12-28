function minRooms(meetings) {
  let best = 0;
  for (const [s] of meetings) {
    // How many meetings are running at the moment this one starts?
    let running = 0;
    for (const [a, b] of meetings) if (a <= s && s < b) running++;
    best = Math.max(best, running);
  }
  return best;
}
