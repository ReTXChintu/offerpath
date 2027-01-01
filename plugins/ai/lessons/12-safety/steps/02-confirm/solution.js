import { randomUUID } from 'node:crypto';

const VALID_MS = 10 * 60 * 1000;

export async function propose({ tools, pending }, user, { name, args }) {
  const tool = tools[name];
  if (tool.effect === 'read') return { status: 'done', result: await tool.run(args, { user }) };

  const actionId = randomUUID();
  await pending.insert(actionId, { name, args, userId: user.id, createdAt: Date.now() });
  return { status: 'needs_confirmation', actionId, summary: tool.summary(args) };
}

export async function confirm({ tools, pending }, user, actionId) {
  const refused = { status: 'refused' };
  const action = await pending.get(actionId);
  if (!action || action.userId !== user.id) return refused;
  if (Date.now() - action.createdAt > VALID_MS) return refused;

  // Of two clicks, only one gets the row.
  const mine = await pending.take(actionId);
  if (!mine) return refused;
  return { status: 'done', result: await tools[mine.name].run(mine.args, { user }) };
}
