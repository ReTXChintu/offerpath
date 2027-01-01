import { validate } from './schema.mjs';

const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

const toolText = (text, isError) => ({ content: [{ type: 'text', text }], isError });

async function callTool(tool, args) {
  const errors = validate(tool.inputSchema, args);
  if (errors.length) return toolText(errors.join('; '), true);
  try {
    return toolText(await tool.run(args), false);
  } catch (error) {
    return toolText(error.message, true);
  }
}

export async function handle(tools, message) {
  if (!('id' in message)) return null;
  const { id, method, params } = message;
  const answer = (result) => ({ jsonrpc: '2.0', id, result });
  const refuse = (code, text) => ({ jsonrpc: '2.0', id, error: { code, message: text } });

  if (method === 'tools/list') {
    const list = Object.entries(tools).map(([name, { description, inputSchema }]) => ({ name, description, inputSchema }));
    return answer({ tools: list });
  }
  if (method === 'tools/call') {
    const name = params?.name;
    if (!Object.hasOwn(tools, name)) return refuse(INVALID_PARAMS, `Unknown tool: ${name}`);
    return answer(await callTool(tools[name], params.arguments ?? {}));
  }
  return refuse(METHOD_NOT_FOUND, `Method not found: ${method}`);
}
