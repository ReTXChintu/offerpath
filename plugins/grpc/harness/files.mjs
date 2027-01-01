// Several files in one editor: a line `// ==== file: orders.proto ====` starts
// a file. Each file is written with empty lines in front, so a line number in
// any message is the line in the editor.
const MARKER = /^\s*\/\/ ?={2,} ?file: ?([\w./-]+) ?={2,}\s*$/;

/** The buffer as files: `[{ name, text }]`. Without a marker it is one file. */
export function splitFiles(code, first = 'main.mjs') {
  const files = [];
  let current = { name: first, at: 0, lines: [] };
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
