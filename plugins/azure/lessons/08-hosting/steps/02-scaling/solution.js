const QUIET_SECONDS = 300;

export function nextReplicas({ min, max, messagesPerReplica }, { messages, current, quietSeconds }) {
  const clamp = (n) => Math.max(min, Math.min(max, n));
  const wanted = clamp(Math.ceil(messages / messagesPerReplica));

  if (wanted > current) {
    const step = current === 0 ? 1 : Math.max(4, 2 * current);
    return clamp(Math.min(wanted, step));
  }
  if (wanted < current && quietSeconds < QUIET_SECONDS) return clamp(current);
  return wanted;
}
