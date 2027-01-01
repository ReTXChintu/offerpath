export function fitHistory(messages, { window, reply, count }) {
  const tokens = (list) => list.reduce((sum, m) => sum + count(m.content), 0);
  const system = messages[0];
  const question = messages.at(-1);

  const turns = [];
  for (const message of messages.slice(1, -1)) {
    if (message.role === 'user' || turns.length === 0) turns.push([]);
    turns.at(-1).push(message);
  }

  let left = window - reply - tokens([system, question]);
  if (left < 0) throw Object.assign(new Error('The question is too long.'), { code: 'TOO_LONG' });

  const kept = [];
  for (const turn of turns.reverse()) {
    left -= tokens(turn);
    if (left < 0) break;
    kept.unshift(...turn);
  }
  return [system, ...kept, question];
}
