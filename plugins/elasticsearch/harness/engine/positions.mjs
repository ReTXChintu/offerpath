// Where a value is in a JSON text: Elasticsearch's messages say [line:column].

/** Every key and value of a JSON text: "a/0/b" → { key: [line, col], value: [line, col], end }. */
export function positionsOf(text) {
  const out = new Map();
  let i = 0;
  const at = (p) => {
    const before = text.slice(0, p);
    const line = before.split('\n').length;
    return [line, p - before.lastIndexOf('\n')];
  };
  const ws = () => {
    while (' \t\r\n'.includes(text[i]) && i < text.length) i++;
  };
  const string = () => {
    const from = i++;
    while (text[i] !== '"' && i < text.length) i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(from, i));
  };
  const value = (path, key) => {
    ws();
    const entry = { key, value: at(i) };
    out.set(path.join('\u0000'), entry);
    if (text[i] === '{' || text[i] === '[') {
      const array = text[i] === '[';
      i++;
      for (let n = 0; ; n++) {
        ws();
        if (text[i] === (array ? ']' : '}') || i >= text.length) break;
        if (text[i] === ',') {
          i++;
          ws();
        }
        if (array) value([...path, String(n)]);
        else {
          const keyAt = at(i);
          const name = string();
          ws();
          i++;
          value([...path, name], keyAt);
        }
      }
      entry.end = at(i);
      i++;
    } else if (text[i] === '"') string();
    else while (i < text.length && !',]} \t\r\n'.includes(text[i])) i++;
  };
  try {
    value([]);
  } catch {
    /* a text that isn't JSON never gets here */
  }
  return out;
}

/** A finder for one body; it reads the text only when somebody asks. */
export function locator(text) {
  let map;
  const find = (path, part) => {
    map ??= positionsOf(text ?? '');
    const p = map.get(path.map(String).join('\u0000'));
    return p?.[part] ?? p?.value ?? [1, 1];
  };
  return { value: (path) => find(path, 'value'), key: (path) => find(path, 'key'), end: (path) => find(path, 'end') };
}
