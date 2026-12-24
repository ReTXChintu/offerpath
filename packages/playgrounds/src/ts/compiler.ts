import type * as TS from 'typescript';

/**
 * TypeScript for `wasm-js` plugins with `runtime.typecheck` (docs/learn.md).
 *
 * The compiler runs natively in the runner's worker (or in Node for
 * `pnpm plugins:verify`), never in QuickJS: it only parses and checks the
 * learner's text, it never runs it. The JavaScript it emits is what then runs
 * in QuickJS, like any other wasm-js code.
 *
 * Measured on a laptop (TypeScript 5.9, ES2023 library, 450 KB of .d.ts):
 * the first check takes about 0.5 s (parsing the library), later checks
 * 15-50 ms, because the library's parsed and bound source file is kept. The
 * same check inside QuickJS took 1.7 s only to load the compiler, on every
 * run, so the compiler stays outside it.
 */

export type TypeScriptModule = typeof TS;

export interface TsDiagnostic {
  /** 1-based, in the checked source. 0 when the diagnostic has no position. */
  line: number;
  column: number;
  /** TypeScript's error number, e.g. 2322 for "Type X is not assignable to type Y". */
  code: number;
  message: string;
  category: 'error' | 'warning' | 'suggestion' | 'message';
}

export interface TsCompileResult {
  /** The emitted JavaScript (CommonJS, ES2022), also when there are type errors. */
  js: string;
  /** Syntax and type errors in the checked source, in order. */
  diagnostics: TsDiagnostic[];
  ms: number;
}

export interface TsCompiler {
  check(source: string): TsCompileResult;
}

/**
 * Globals QuickJS's prelude defines (`quickjs/host.ts`), so learner code can
 * use them without the DOM library.
 */
export const PLAYGROUND_GLOBALS_DTS = `
interface Console {
  log(...data: any[]): void;
  info(...data: any[]): void;
  debug(...data: any[]): void;
  warn(...data: any[]): void;
  error(...data: any[]): void;
}
declare var console: Console;
declare function setTimeout(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearTimeout(id: number | undefined): void;
declare function setInterval(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearInterval(id: number | undefined): void;
declare function queueMicrotask(callback: () => void): void;
declare function structuredClone<T>(value: T): T;
declare var performance: { now(): number };
declare var exports: any;
`;

const MAIN = 'main.ts';
const LIB = 'lib.d.ts';
const GLOBALS = 'playground-globals.d.ts';

const CATEGORY: Record<number, TsDiagnostic['category']> = {
  0: 'warning',
  1: 'error',
  2: 'suggestion',
  3: 'message',
};

/**
 * One compiler per plugin: `lib` is the plugin's `runtime.typecheck` file
 * (the ES library, built by plugins/build.mjs from TypeScript's own lib files).
 */
export function createTsCompiler(ts: TypeScriptModule, lib: string): TsCompiler {
  const options: TS.CompilerOptions = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleDetection: ts.ModuleDetectionKind.Force,
    strict: true,
    noLib: true,
    skipLibCheck: true,
    noEmitOnError: false,
    noImplicitOverride: true,
    noFallthroughCasesInSwitch: true,
    useDefineForClassFields: true,
    types: [],
    newLine: ts.NewLineKind.LineFeed,
  };
  // Parsed (and bound) once; reusing the same SourceFile objects is what makes later checks fast.
  const cached = new Map<string, TS.SourceFile>();
  const fixed: Record<string, string> = { [LIB]: lib, [GLOBALS]: PLAYGROUND_GLOBALS_DTS };
  let oldProgram: TS.Program | undefined;

  return {
    check(source) {
      const started = Date.now();
      let js = '';
      const host: TS.CompilerHost = {
        getSourceFile(name, languageVersion) {
          if (name === MAIN) return ts.createSourceFile(name, source, languageVersion, true);
          const text = fixed[name];
          if (text === undefined) return undefined;
          let sf = cached.get(name);
          if (!sf) {
            sf = ts.createSourceFile(name, text, languageVersion, false);
            cached.set(name, sf);
          }
          return sf;
        },
        writeFile(name, data) {
          if (name.endsWith('.js')) js = data;
        },
        getDefaultLibFileName: () => LIB,
        useCaseSensitiveFileNames: () => true,
        getCanonicalFileName: (f) => f,
        getCurrentDirectory: () => '',
        getNewLine: () => '\n',
        fileExists: (f) => f === MAIN || f in fixed,
        readFile: (f) => (f === MAIN ? source : fixed[f]),
        directoryExists: () => true,
        getDirectories: () => [],
      };
      const program = ts.createProgram({
        rootNames: [LIB, GLOBALS, MAIN],
        options,
        host,
        oldProgram,
      });
      oldProgram = program;
      const main = program.getSourceFile(MAIN)!;
      const diagnostics = [
        ...program.getSyntacticDiagnostics(main),
        ...program.getSemanticDiagnostics(main),
      ].map((d): TsDiagnostic => {
        const pos =
          d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start) : null;
        return {
          line: pos ? pos.line + 1 : 0,
          column: pos ? pos.character + 1 : 0,
          code: d.code,
          message: ts.flattenDiagnosticMessageText(d.messageText, '\n'),
          category: CATEGORY[d.category] ?? 'error',
        };
      });
      program.emit(main);
      return { js, diagnostics, ms: Date.now() - started };
    },
  };
}

/** `import('typescript')` gives the namespace or, through a bundler, `{ default }`. */
export function typeScriptFrom(mod: unknown): TypeScriptModule {
  const m = mod as { default?: TypeScriptModule } & Partial<TypeScriptModule>;
  return (typeof m.createProgram === 'function' ? m : m.default) as TypeScriptModule;
}

/** "line 3: Type 'string' is not assignable to type 'number'." lines for the output panel. */
export function formatDiagnostics(diagnostics: TsDiagnostic[]): string {
  return diagnostics
    .map((d) => `${d.line ? `line ${d.line}: ` : ''}${d.message} (TS${d.code})`)
    .join('\n');
}
