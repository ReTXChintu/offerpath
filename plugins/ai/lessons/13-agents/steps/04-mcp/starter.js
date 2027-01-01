import { validate } from './schema.mjs';

export async function handle(tools, message) {
  const { id, method, params } = message;
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: Object.keys(tools) } };
  }
  // TODO: tools/call, the two kinds of errors, notifications
  return { jsonrpc: '2.0', id, result: {} };
}
