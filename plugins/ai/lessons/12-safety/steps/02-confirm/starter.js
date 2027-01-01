import { randomUUID } from 'node:crypto';

export async function propose({ tools, pending }, user, call) {
  // The model wants it, so it happens.
  return { status: 'done', result: await tools[call.name].run(call.args, { user }) };
}

export async function confirm({ tools, pending }, user, actionId) {
  // TODO
  return { status: 'refused' };
}
