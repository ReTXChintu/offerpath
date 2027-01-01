const fuse = (ls, k) => { const m = {}; for (const l of ls) l.forEach((r, i) => { (m[r.id] ??= { r, s: 0 }).s += 1 / (61 + i); }); return Object.values(m).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.r); };
export async function searchFor({ llm, store }, user, q, k) {
  if (!user || !user.tenantId || !['customer', 'staff'].includes(user.role)) throw Object.assign(new Error('no'), { code: 'NO_ACCESS' });
  const where = { tenantId: ['public', user.tenantId], audience: user.role === 'staff' ? ['staff', 'customer'] : 'customer' };
  const v = (await llm.embed([q]))[0]; return fuse([await store.vectorSearch(v, { k: 30, where }), await store.keywordSearch(q, { k: 30, where })], k);
}
