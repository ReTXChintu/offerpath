// Reads a page the way a browser would, for the XSS and CSP lessons
// (docs/learn.md, "Node plugins"): the HTML is parsed by parse5, a real HTML
// parser, so "is there a script in it?" is asked of the parsed tree, never of
// the text. `run()` says which scripts a browser would start, under the
// Content-Security-Policy the page came with. Nothing is ever executed.
//
// Simplified: script sources are matched by 'self', 'none', 'unsafe-inline',
// 'strict-dynamic' (ignored, as for scripts written in the page), nonces,
// sha256 hashes, https: and plain origins.
import { createHash } from 'node:crypto';

import { parse } from 'parse5';

const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);

/** A Content-Security-Policy header as a map: directive → its values. The first of two equal directives counts. */
export function parsePolicy(header) {
  const policy = {};
  for (const part of String(header ?? '').split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name && !(name.toLowerCase() in policy)) policy[name.toLowerCase()] = values;
  }
  return policy;
}

export function readPage(html, { csp, url = 'https://shop.test/' } = {}) {
  const elements = [];
  const walk = (node) => {
    if (node.tagName)
      elements.push({
        tag: node.tagName,
        attrs: Object.fromEntries(node.attrs.map((a) => [a.name, a.value])),
        text: textOf(node),
      });
    for (const child of node.childNodes ?? []) walk(child);
    if (node.content) walk(node.content);
  };
  const textOf = (node) => (node.nodeName === '#text' ? node.value : (node.childNodes ?? []).map(textOf).join(''));
  walk(parse(String(html ?? '')));

  const policy = csp === undefined ? null : parsePolicy(csp);
  const sources = policy ? (policy['script-src'] ?? policy['default-src'] ?? null) : null;
  const strict = sources?.some((s) => /^'(nonce-|sha\d+-|strict-dynamic')/.test(s)) ?? false;
  const inlineAllowed = ({ nonce, text } = {}) => {
    if (!sources) return true;
    if (nonce && sources.includes(`'nonce-${nonce}'`)) return true;
    if (text !== undefined && sources.includes(`'sha256-${createHash('sha256').update(text).digest('base64')}'`)) return true;
    return sources.includes("'unsafe-inline'") && !strict;
  };
  const fileAllowed = (src, nonce) => {
    if (!sources) return true;
    if (nonce && sources.includes(`'nonce-${nonce}'`)) return true;
    if (sources.includes("'strict-dynamic'")) return false;
    const target = new URL(src, url);
    return sources.some(
      (s) =>
        s === '*' ||
        (s === "'self'" && target.origin === new URL(url).origin) ||
        (/^https?:$/.test(s) && target.protocol === s) ||
        (/^(https?:\/\/)?[\w.*-]+(:\d+)?(\/.*)?$/.test(s) && target.host === s.replace(/^https?:\/\//, '').split('/')[0]),
    );
  };

  /** Every piece of script in the page: `{ kind, code, runs }`. `runs` is false when the policy stops it. */
  const scripts = elements.flatMap((el) => {
    const found = [];
    if (el.tag === 'script') {
      const { src, nonce } = el.attrs;
      found.push(
        src === undefined
          ? { kind: 'inline', code: el.text, runs: inlineAllowed({ nonce, text: el.text }) }
          : { kind: 'file', code: src, runs: fileAllowed(src, nonce) },
      );
    }
    for (const [name, value] of Object.entries(el.attrs)) {
      if (/^on/.test(name)) found.push({ kind: `the ${name} attribute of <${el.tag}>`, code: value, runs: inlineAllowed() });
      // A browser drops tabs, line breaks and leading control characters before it reads the scheme.
      // eslint-disable-next-line no-control-regex
      if (URL_ATTRIBUTES.has(name) && /^javascript:/i.test(value.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, '')))
        found.push({ kind: `a javascript: address in ${name}`, code: value, runs: inlineAllowed() });
    }
    if (el.tag === 'iframe' && el.attrs.srcdoc !== undefined) found.push({ kind: 'an iframe with srcdoc', code: el.attrs.srcdoc, runs: inlineAllowed() });
    return found;
  });

  return {
    elements,
    scripts,
    policy,
    find: (tag, test = () => true) => elements.filter((e) => e.tag === tag && test(e)),
    text: elements.find((e) => e.tag === 'body')?.text ?? '',
  };
}
