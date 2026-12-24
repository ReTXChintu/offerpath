function makeHandlers(labels) {
  const handlers = [];
  for (let i = 0; i < labels.length; i++) {
    handlers.push(() => `${i}: ${labels[i]}`);
  }
  return handlers;
}
