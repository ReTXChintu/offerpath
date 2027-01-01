import { validate } from './schema.mjs';

export async function runTool(tools, call, { user }) {
  const answer = (content) => ({ role: 'tool', toolCallId: call.id, content: JSON.stringify(content) });
  const refuse = (error) => answer({ ok: false, error });

  if (!Object.hasOwn(tools, call.name)) {
    return refuse(`There is no tool "${call.name}". The tools are: ${Object.keys(tools).join(', ')}.`);
  }
  const tool = tools[call.name];

  let args;
  try {
    args = JSON.parse(call.arguments);
  } catch {
    return refuse('The arguments are not valid JSON.');
  }
  const errors = validate(tool.parameters, args);
  if (errors.length) return refuse(errors.join('; '));

  try {
    return answer({ ok: true, result: await tool.run(args, { user }) });
  } catch (error) {
    console.error(`Tool ${call.name} failed:`, error);
    return refuse('The tool failed.');
  }
}
