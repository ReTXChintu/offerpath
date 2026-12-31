export function nextReplicas(rule, state) {
  return Math.round(state.messages / rule.messagesPerReplica);
}
