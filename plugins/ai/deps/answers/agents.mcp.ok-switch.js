import { validate } from './schema.mjs';
export async function handle(tools, m) { if (m.id === undefined) return null; const base = { jsonrpc: '2.0', id: m.id }; const err = (code, message) => ({ ...base, error: { code, message } });
  switch (m.method) { case 'tools/list': return { ...base, result: { tools: Object.keys(tools).map((name) => ({ name, inputSchema: tools[name].inputSchema, description: tools[name].description })) } };
    case 'tools/call': { const { name, arguments: a = {} } = m.params; if (!Object.keys(tools).includes(name)) return err(-32602, 'Unknown tool'); const res = (text, isError = false) => ({ ...base, result: { isError, content: [{ type: 'text', text }] } }); const e = validate(tools[name].inputSchema, a); if (e.length) return res(e.join('\n'), true); try { return res(await tools[name].run(a)); } catch (x) { return res(x.message, true); } }
    default: return err(-32601, 'Method not found'); } }
