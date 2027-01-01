// One shard: documents by id, a write buffer, and Lucene-like segments that
// a refresh makes searchable. A deleted or replaced document stays in its
// segment (and in the statistics) until nothing in the segment is alive, or a
// force merge. Real servers also merge segments on their own; this one doesn't.
import { EsError } from './errors.mjs';

/** Murmur3 (32 bit) over the UTF-16 bytes, as Elasticsearch hashes a routing value. */
export function murmur3(text) {
  const data = Buffer.from(text, 'utf16le');
  let h = 0;
  const mix = (k) => Math.imul((Math.imul(k, 0xcc9e2d51) << 15) | (Math.imul(k, 0xcc9e2d51) >>> 17), 0x1b873593);
  const full = data.length - (data.length % 4);
  for (let i = 0; i < full; i += 4) {
    h ^= mix(data.readInt32LE(i));
    h = (Math.imul((h << 13) | (h >>> 19), 5) + 0xe6546b64) | 0;
  }
  let k = 0;
  for (let i = data.length - 1; i >= full; i--) k = (k << 8) | data[i];
  if (data.length % 4) h ^= mix(k);
  h ^= data.length;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return h ^ (h >>> 16);
}
/** Which of `n` shards a routing value goes to. (Indices made by versions before 9 spread the hash differently.) */
export const shardFor = (routing, n) => ((murmur3(routing) % n) + n) % n;

/** Terms of one kind of unit (the documents, or the objects of one nested field) in one segment. */
class Scope {
  constructor(units) {
    this.units = units; // { doc, fields, source?, offset? }
    this.fields = new Map(); // field → { terms: Map(term → [{ unit, freq, positions }]), docCount, total }
    units.forEach((u, unit) => {
      for (const [name, f] of u.fields) {
        if (!f.terms) continue;
        const e = this.fields.get(name) ?? { terms: new Map(), docCount: 0, total: 0 };
        this.fields.set(name, e);
        if (f.length) e.docCount++;
        for (const [term, { freq, positions }] of f.terms) {
          e.total += freq;
          const list = e.terms.get(term) ?? [];
          list.push({ unit, freq, positions });
          e.terms.set(term, list);
        }
      }
    });
  }
}
class Segment {
  constructor(docs) {
    this.docs = docs;
    this.scopes = new Map([['', new Scope(docs.map((d, doc) => ({ doc, fields: d.fields })))]]);
    for (const path of new Set(docs.flatMap((d) => [...d.nested.keys()])))
      this.scopes.set(path, new Scope(docs.flatMap((d, doc) => (d.nested.get(path) ?? []).map((u) => ({ ...u, doc })))));
  }
}
const EMPTY = new Scope([]);

export class Shard {
  constructor(number) {
    this.number = number;
    this.latest = new Map(); // id → the newest document, or its tombstone
    this.seqNo = 0;
    this.buffer = [];
    this.dead = new Set(); // replaced or deleted, not yet visible to searches
    this.searcher = { segments: [], live: [] };
    this.dirty = false;
  }

  get(id) {
    const d = this.latest.get(id);
    return d && !d.deleted ? d : undefined;
  }

  /** Checks the version, then stores a parsed document (or a delete). */
  write(id, doc, { ifSeqNo, ifPrimaryTerm, version, versionType = 'internal', create, uuid, index } = {}) {
    const old = this.latest.get(id);
    const alive = old && !old.deleted;
    const conflict = (reason) => new EsError(409, 'version_conflict_engine_exception', `[${id}]: version conflict, ${reason}`, { index_uuid: uuid, shard: String(this.number), index });
    if (create && alive) throw conflict(`document already exists (current version [${old.version}])`);
    if (ifSeqNo !== undefined && (!alive || old.seqNo !== ifSeqNo || ifPrimaryTerm !== 1))
      throw conflict(`required seqNo [${ifSeqNo}], primary term [${ifPrimaryTerm}]. ${alive ? `current document has seqNo [${old.seqNo}] and primary term [1]` : 'but no document was found'}`);
    if (versionType !== 'internal' && old && (versionType === 'external_gte' ? old.version > version : old.version >= version))
      throw conflict(`current version [${old.version}] is higher ${versionType === 'external_gte' ? 'than' : 'or equal to'} the one provided [${version}]`);
    const entry = { ...doc, id, version: versionType === 'internal' ? (old?.version ?? 0) + 1 : version, seqNo: this.seqNo++, existed: Boolean(alive) };
    this.latest.set(id, entry);
    if (alive) this.dead.add(old);
    if (!entry.deleted) this.buffer.push(entry);
    this.dirty = true;
    return entry;
  }

  /** Makes every write so far visible to searches. */
  refresh() {
    if (!this.dirty) return;
    const segments = [...this.searcher.segments];
    let live = [...this.searcher.live];
    if (this.buffer.length) {
      segments.push(new Segment(this.buffer));
      live.push(new Set(this.buffer.keys()));
    }
    if (this.dead.size) live = live.map((set, i) => new Set([...set].filter((d) => !this.dead.has(segments[i].docs[d]))));
    const keep = segments.map((_, i) => live[i].size > 0);
    this.searcher = { segments: segments.filter((_, i) => keep[i]), live: live.filter((_, i) => keep[i]) };
    this.buffer = [];
    this.dead = new Set();
    this.dirty = false;
  }

  /** One segment with only the living documents. */
  merge() {
    this.refresh();
    const docs = this.searcher.segments.flatMap((s, i) => s.docs.filter((_, d) => this.searcher.live[i].has(d)));
    this.searcher = docs.length ? { segments: [new Segment(docs)], live: [new Set(docs.keys())] } : { segments: [], live: [] };
  }
}

/** What a query needs from one shard's searcher: scopes per segment, and statistics over all of them. */
export class Reader {
  constructor(searcher, shard) {
    this.searcher = searcher;
    this.shard = shard;
    this.stats = new Map();
    this.others = null; // the other shards' readers, with dfs_query_then_fetch
  }
  scope(segment, path) {
    return this.searcher.segments[segment].scopes.get(path) ?? EMPTY;
  }
  each(path, name, read) {
    let sum = 0;
    for (const r of this.others ?? [this]) for (const s of r.searcher.segments) sum += read(s.scopes.get(path)?.fields.get(name)) ?? 0;
    return sum;
  }
  field(path, name) {
    const key = `${path}\u0000${name}`;
    if (!this.stats.has(key)) this.stats.set(key, { docCount: this.each(path, name, (f) => f?.docCount), total: this.each(path, name, (f) => f?.total) });
    return this.stats.get(key);
  }
  docFreq(path, name, term) {
    return this.each(path, name, (f) => f?.terms.get(term)?.length);
  }
  /** All distinct terms of a field, sorted. */
  terms(path, name) {
    const out = new Set();
    for (const s of this.searcher.segments) for (const t of s.scopes.get(path)?.fields.get(name)?.terms.keys() ?? []) out.add(t);
    return [...out].sort((a, b) => (a < b ? -1 : 1));
  }
}
