import { validate } from './schema.mjs';

export async function runTool(tools, call, { user }) {
  const tool = tools[call.name];
  const args = JSON.parse(call.arguments);
  // TODO: unknown tools, wrong arguments, failing tools
  const result = await tool.run(args, { user: args.user ?? user });
  return { role: 'tool', toolCallId: call.id, content: JSON.stringify({ ok: true, result }) };
}
