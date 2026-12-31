// The Kubernetes plugin's pack build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node. It downloads
// Kubernetes' own OpenAPI document (every kind of the API, 4.5 MB) from a pinned
// commit, checks it by sha256, and keeps only the kinds the lab's cluster runs
// (harness/kinds.mjs) with the types they use, without the descriptions:
// pack-data/schemas/kubernetes.json, about 60 KB, with its licence.
// To update it: change VERSION and COMMIT, run build-packs.mjs kubernetes, and put
// the new sha256 it prints in here.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { KINDS } from './harness/kinds.mjs';

const VERSION = '1.37.4';
const COMMIT = 'f1f5c455cad34a306c94bf844cc68f5feb1ee861';
const raw = (file) => `https://raw.githubusercontent.com/kubernetes/kubernetes/${COMMIT}/${file}`;
const SWAGGER = {
  url: raw('api/openapi-spec/swagger.json'),
  sha256: '465276aedf437726de5a6ed23a41b86d78bb0d347edf251a755ae26a93cdd8a6',
};
const LICENSE = {
  url: raw('LICENSE'),
  sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
};

async function download({ url, sha256 }) {
  let body = null;
  for (let attempt = 1; attempt <= 3 && !body; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) throw new Error(`[kubernetes pack] could not download ${url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  const sha = createHash('sha256').update(body).digest('hex');
  if (sha !== sha256) throw new Error(`[kubernetes pack] ${url}: sha256 ${sha}, expected ${sha256}`);
  return body;
}

const swagger = JSON.parse((await download(SWAGGER)).toString('utf8'));
const license = await download(LICENSE);

/** What a check needs of a type: its shape, its merge keys (Kustomize) and nothing to read. */
const KEEP = [
  'type',
  'format',
  'required',
  'enum',
  'x-kubernetes-patch-merge-key',
  'x-kubernetes-patch-strategy',
];
const refName = (ref) => ref.replace('#/definitions/', '');
const definitions = {};
const queue = [];
function slim(schema) {
  const out = {};
  for (const k of KEEP) if (schema[k] !== undefined) out[k] = schema[k];
  if (schema.$ref) {
    out.$ref = refName(schema.$ref);
    queue.push(out.$ref);
  }
  if (schema.items) out.items = slim(schema.items);
  if (schema.additionalProperties) out.additionalProperties = slim(schema.additionalProperties);
  if (schema.properties)
    out.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([k, v]) => [k, slim(v)]),
    );
  return out;
}

const kinds = {};
for (const { apiVersion, kind } of KINDS) {
  const [group, version] = apiVersion.includes('/') ? apiVersion.split('/') : ['', apiVersion];
  const name = Object.keys(swagger.definitions).find((n) =>
    (swagger.definitions[n]['x-kubernetes-group-version-kind'] ?? []).some(
      (g) => g.group === group && g.version === version && g.kind === kind,
    ),
  );
  if (!name) throw new Error(`[kubernetes pack] the OpenAPI document has no ${apiVersion} ${kind}`);
  kinds[`${apiVersion}/${kind}`] = name;
  queue.push(name);
}
// Every kind and version of the API by name: "no matches for kind" can say where a kind lives.
const known = {};
for (const def of Object.values(swagger.definitions))
  for (const g of def['x-kubernetes-group-version-kind'] ?? []) {
    const v = g.group ? `${g.group}/${g.version}` : g.version;
    if (/(Options|Status|List|Event)$/.test(g.kind)) continue;
    (known[g.kind] ??= []).push(v);
  }
while (queue.length) {
  const name = queue.shift();
  definitions[name] ??= slim(swagger.definitions[name]);
}

const dir = path.join(process.cwd(), 'pack-data', 'schemas');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'kubernetes.json');
fs.writeFileSync(file, JSON.stringify({ version: VERSION, kinds, known, definitions }));
fs.writeFileSync(path.join(dir, 'LICENSE-kubernetes.txt'), license);
fs.writeFileSync(
  path.join(dir, 'NOTICE.txt'),
  [
    `kubernetes.json: cut from Kubernetes ${VERSION}'s OpenAPI document,`,
    `  https://github.com/kubernetes/kubernetes (commit ${COMMIT}, api/openapi-spec/swagger.json),`,
    '  Apache License 2.0 (LICENSE-kubernetes.txt).',
    'Changed: only the kinds this lab uses are kept, without descriptions.',
    '',
  ].join('\n'),
);
// eslint-disable-next-line no-console -- a build script
console.log(
  `[kubernetes pack] ${Object.keys(kinds).length} kinds of Kubernetes ${VERSION}, ${Object.keys(definitions).length} types, ${(fs.statSync(file).size / 1000).toFixed(0)} KB`,
);
