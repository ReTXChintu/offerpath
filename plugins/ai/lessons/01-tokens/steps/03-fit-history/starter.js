export function fitHistory(messages, { window, reply, count }) {
  // Keeps the newest messages, but forgets the rules above.
  const kept = [];
  let used = 0;
  for (const message of [...messages].reverse()) {
    used += count(message.content);
    if (used > window) break;
    kept.unshift(message);
  }
  return kept;
}
