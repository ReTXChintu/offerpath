import crypto from 'node:crypto';
const pick = (s) => parseInt(crypto.createHash('md5').update(s).digest('hex').slice(0, 8), 16) % 100;
export const createPrompts = (p, r) => ({
  versionFor: (n, u) => { const x = r[n]; if (!x) throw new Error('unknown'); return pick(n + '/' + u) < x.percent ? x.next : x.stable; },
  render: (n, v, values) => { const t = p[n][v]; if (!t) throw new Error('unknown'); return t.replace(/{{(.+?)}}/g, (m, k) => { if (!(k in values)) throw new Error('missing ' + k); return String(values[k]); }); },
});
