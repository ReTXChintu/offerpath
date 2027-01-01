// One editor buffer as files, as in the Testing and NestJS plugins.
const MARKER = /^(?:\/\/|<!--) ==== file: ([\w./-]+\.(?:vue|ts)) ====(?: -->)?[ \t]*$/;

/**
 * The buffer as files. It can hold several, each after a line
 * `// ==== file: JobCard.vue ====`; without markers it is `App.vue` or `main.ts`. Every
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
  if (files.length === 1 && /^\s*<(script|template)\b/m.test(code)) files[0].name = 'App.vue';
  return files
    .filter((f, i) => i > 0 || files.length === 1 || f.lines.some((l) => l.trim()))
    .map((f) => ({ name: f.name, text: '\n'.repeat(f.at) + f.lines.join('\n') }));
}
