// node:util's inspect, enough for console.log of objects in QuickJS.
export function inspect(value, options = {}) {
  const depth = options.depth ?? 2;
  const seen = new Set();
  const show = (v, d) => {
    if (typeof v === 'string') return d === 0 ? v : `'${v}'`;
    if (typeof v === 'function') return `[Function${v.name ? `: ${v.name}` : ''}]`;
    if (v instanceof Error) return v.stack || `${v.name}: ${v.message}`;
    if (v === null || typeof v !== 'object') return String(v);
    if (seen.has(v)) return '[Circular]';
    if (d > depth) return Array.isArray(v) ? '[Array]' : '[Object]';
    seen.add(v);
    const out = Array.isArray(v)
      ? `[ ${v.map((x) => show(x, d + 1)).join(', ')} ]`
      : `{ ${Object.entries(v)
          .map(([k, x]) => `${k}: ${show(x, d + 1)}`)
          .join(', ')} }`;
    seen.delete(v);
    return out.replace('[  ]', '[]').replace('{  }', '{}');
  };
  return show(value, 0);
}

export default { inspect };
