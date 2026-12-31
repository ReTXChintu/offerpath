// TypeScript → CommonJS for the NestJS plugin (docs/learn.md, "Node plugins").
//
// Nest injects by type: `constructor(private jobs: JobsService)` only works
// because the compiler writes the parameter types down
// (`design:paramtypes`, tsconfig's emitDecoratorMetadata). esbuild can't, so
// this uses TypeScript's own transpileModule: pure JavaScript, the compiler
// `nest build` uses by default, and its syntax errors carry the line.
// Types are not checked, only removed.
import { readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';

const MARKER = /^\/\/ ==== file: ([\w./-]+\.ts) ====[ \t]*$/;

let ts;
export async function loadCompiler() {
  ts ??= (await import('typescript')).default;
}

/**
 * The editor's buffer as files. One buffer can hold several, each after a line
 * `// ==== file: jobs.service.ts ====`; without markers it is `main.ts`. Every
 * file is padded with empty lines, so its line numbers are the buffer's.
 */
export function splitFiles(code) {
  const files = [];
  let current = { name: 'main.ts', at: 0, lines: [] };
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  lines.forEach((line, i) => {
    const m = MARKER.exec(line);
    if (!m) return void current.lines.push(line);
    files.push(current);
    current = { name: m[1], at: i + 1, lines: [] };
  });
  files.push(current);
  return files
    .filter((f, i) => i > 0 || files.length === 1 || f.lines.some((l) => l.trim()))
    .map((f) => ({ name: f.name, text: '\n'.repeat(f.at) + f.lines.join('\n') }));
}

export class CompileError extends Error {}

/** One TypeScript file → { js }, with an inline source map; throws CompileError with the line. */
export function compile(text, name) {
  const r = ts.transpileModule(text, {
    fileName: name,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      // As in the tsconfig `nest new` writes.
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      useDefineForClassFields: false,
      esModuleInterop: true,
      inlineSourceMap: true,
    },
  });
  const errors = (r.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) {
    const first = errors[0];
    const said = ts.flattenDiagnosticMessageText(first.messageText, ' ');
    if (first.file && first.start !== undefined) {
      const { line } = first.file.getLineAndCharacterOfPosition(first.start);
      const source = text.split('\n')[line]?.trim().slice(0, 80);
      throw new CompileError(`syntax error on line ${line + 1}: ${said}${source ? ` (${source})` : ''}`);
    }
    throw new CompileError(`syntax error: ${said}`);
  }
  return r.outputText;
}

/**
 * The learner's line for a SyntaxError Node found in the compiled file (an
 * `await` outside an async function: TypeScript only reports it with types).
 */
export function lineOfNodeSyntaxError(err) {
  const m = /^(?:file:\/\/\/)?(.+?\.js):(\d+)\n(.*)\n(\s*)\^/.exec(String(err?.stack ?? ''));
  if (!m) return null;
  try {
    const js = readFileSync(m[1], 'utf8');
    const b64 = /sourceMappingURL=data:application\/json;base64,([\w+/=]+)/.exec(js)?.[1];
    const map = new SourceMap(JSON.parse(Buffer.from(b64, 'base64').toString('utf8')));
    const entry = map.findEntry(Number(m[2]) - 1, m[4].length);
    return entry.originalLine === undefined ? null : entry.originalLine + 1;
  } catch {
    return null;
  }
}
