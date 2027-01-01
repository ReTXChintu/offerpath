// One index of the model: its settings, mapping, shards and refreshes.
import { randomBytes } from 'node:crypto';

import { createAnalysis } from './analysis.mjs';
import { duration } from './dates.mjs';
import { EsError, illegal, notModelled } from './errors.mjs';
import { fieldsOf, parseMapping } from './mapping.mjs';
import { Shard, shardFor } from './shard.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
export const uuid = () => randomBytes(16).toString('base64url');

/** { index: { a: { b: 1 } }, "index.c": 2, d: 3 } → { 'a.b': 1, c: 2, d: 3 }. `analysis` stays a tree. */
export function flatSettings(settings) {
  const out = {};
  const walk = (o, prefix) => {
    for (const [k, v] of Object.entries(o)) {
      const name = (prefix ? `${prefix}.${k}` : k).replace(/^index\./, '');
      if (name === 'index') walk(v, '');
      else if (name === 'analysis') out.analysis = v;
      else if (isObject(v)) walk(v, name);
      else out[name] = v;
    }
  };
  walk(settings ?? {}, '');
  return out;
}

const DYNAMIC = ['refresh_interval', 'number_of_replicas'];
export const FIXED = ['number_of_shards', 'analysis', 'max_ngram_diff'];
const REAL = ['max_result_window', 'auto_expand_replicas', 'blocks', 'codec', 'mapping', 'number_of_routing_shards', 'mode', 'sort', 'lifecycle', 'default_pipeline', 'final_pipeline', 'hidden', 'priority', 'routing_partition_size', 'routing', 'similarity', 'search', 'translog', 'merge', 'max_inner_result_window', 'max_terms_count', 'max_shingle_diff'];
export function checkSettings(s) {
  for (const k of Object.keys(s)) {
    if (DYNAMIC.includes(k) || FIXED.includes(k)) continue;
    if (REAL.some((r) => k === r || k.startsWith(`${r}.`))) throw notModelled(`the index setting [index.${k}]`);
    throw illegal(`unknown setting [index.${k}] please check that any required plugins are installed, or check the breaking changes documentation for removed settings`);
  }
  for (const [k, min] of [['number_of_shards', 1], ['number_of_replicas', 0]])
    if (s[k] !== undefined && s[k] !== null && !(Number(s[k]) >= min)) throw illegal(`Failed to parse value [${s[k]}] for setting [index.${k}] must be >= ${min}`);
  if (Number(s.number_of_shards ?? 1) > 32) throw notModelled('room for more than 32 shards in one index');
  if (s.refresh_interval !== undefined && s.refresh_interval !== null) duration(s.refresh_interval, 'index.refresh_interval');
}

const stringify = (v) => (Array.isArray(v) ? v.map(stringify) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, stringify(x)])) : String(v));

export class Index {
  constructor(name, { settings = {}, mappings } = {}) {
    this.name = name;
    this.uuid = uuid();
    this.created = Date.now();
    this.settings = flatSettings(settings);
    checkSettings(this.settings);
    this.analysis = createAnalysis(this.settings.analysis, { maxNgramDiff: this.settings.max_ngram_diff });
    this.setMapping(parseMapping(mappings, this.analysis));
    this.shards = Array.from({ length: Number(this.settings.number_of_shards ?? 1) }, (_, i) => new Shard(i));
    this.waiting = [];
  }
  setMapping(mapping) {
    this.mapping = mapping;
    this.fields = fieldsOf(mapping);
  }
  get replicas() {
    return Number(this.settings.number_of_replicas ?? 1);
  }
  /** One node: the primary is written, its replicas have nowhere to live. */
  get copies() {
    return { total: 1 + this.replicas, successful: 1, failed: 0 };
  }
  get interval() {
    return duration(this.settings.refresh_interval ?? '1s', 'index.refresh_interval');
  }
  get dirty() {
    return this.shards.some((s) => s.dirty);
  }
  /** Makes writes searchable, and lets `refresh=wait_for` go on. */
  refresh() {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const s of this.shards) s.refresh();
    for (const done of this.waiting.splice(0)) done();
  }
  /** After a write: the refresh that comes by itself is one interval away. */
  schedule() {
    if (this.timer || !this.dirty || !(this.interval > 0)) return;
    this.timer = setTimeout(() => this.refresh(), this.interval);
  }
  change(settings) {
    for (const [k, v] of Object.entries(settings)) {
      if (v === null) delete this.settings[k];
      else this.settings[k] = v;
    }
    clearTimeout(this.timer);
    this.timer = undefined;
    this.schedule();
  }
  close() {
    clearTimeout(this.timer);
    for (const done of this.waiting.splice(0)) done();
  }
  shardOf(id, routing) {
    return this.shards[shardFor(String(routing ?? id), this.shards.length)];
  }
  showSettings() {
    const { analysis, number_of_shards: _s, number_of_replicas: _r, ...rest } = this.settings;
    return {
      index: {
        routing: { allocation: { include: { _tier_preference: 'data_content' } } },
        ...stringify(rest),
        number_of_shards: String(this.shards.length),
        provided_name: this.name,
        creation_date: String(this.created),
        number_of_replicas: String(this.replicas),
        ...(analysis ? { analysis: stringify(analysis) } : {}),
        uuid: this.uuid,
        version: { created: '9127000' },
      },
    };
  }
}

export const nameError = (index, why) => new EsError(400, 'invalid_index_name_exception', `Invalid index name [${index}], ${why}`, { index_uuid: '_na_', index });
export function checkName(name) {
  if (name !== name.toLowerCase()) throw nameError(name, 'must be lowercase');
  if (/^[_+-]/.test(name)) throw nameError(name, "must not start with '_', '-', or '+'");
  if (/[\\/*?"<>| ,]/.test(name)) throw nameError(name, `must not contain the following characters ['\\','/','*','?','"','<','>','|',' ',',']`);
  if (/[#:]/.test(name)) throw nameError(name, `must not contain '${/[#:]/.exec(name)[0]}'`);
  if (name === '.' || name === '..') throw nameError(name, "must not be '.' or '..'");
}
