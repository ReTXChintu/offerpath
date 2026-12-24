// The GraphQL plugin's library: the playground's own engine (lib/ and its
// checks), run inside QuickJS. The wasm-js runner calls playground.check().
import './shims/buffer.js';
import { checkLesson, runLesson } from './lib/kinds.js';
import { specs } from './lessons/checks/index.js';
import { lessonKinds } from './lesson-kinds.js';

const toOutput = (block) => {
  if (block.type === 'request') {
    const title = block.title ?? 'Response';
    const out = [{ type: 'json', title, status: block.status, value: block.body }];
    if (block.trips && block.trips.length) {
      out.push({
        type: 'logs',
        lines: [`${block.trips.length} database trip(s):`, ...block.trips.map((t) => `  ${t}`)],
      });
    }
    if (block.serverLog && block.serverLog.length) {
      out.push({ type: 'logs', lines: block.serverLog.map((l) => `server log: ${l}`) });
    }
    if (block.note) out.push({ type: 'text', tone: 'info', text: block.note });
    return out;
  }
  if (block.type === 'logs') return [{ type: 'logs', lines: block.lines }];
  if (block.type === 'text')
    return [{ type: 'text', tone: block.tone ?? 'info', text: block.text }];
  return [{ type: 'text', tone: 'info', text: JSON.stringify(block) }];
};

globalThis.playground = {
  async check(step, code) {
    const lesson = {
      id: step.id,
      kind: lessonKinds[step.id] ?? 'client',
      solution: step.solution,
      starter: step.starter,
      variables: step.extra['variables.json'],
    };
    const spec = specs[step.id] ?? {};
    const results = await checkLesson(lesson, spec, code);
    let blocks;
    try {
      blocks = await runLesson(lesson, spec, code, lesson.variables);
    } catch (e) {
      blocks = [{ type: 'text', tone: 'error', text: e && e.message ? e.message : String(e) }];
    }
    return {
      checks: results.map((r, i) => ({
        id: `check-${i + 1}`,
        label: r.name,
        ok: r.pass === true,
        ...(r.message ? { message: r.message } : {}),
      })),
      output: blocks.flatMap(toOutput),
    };
  },
};
