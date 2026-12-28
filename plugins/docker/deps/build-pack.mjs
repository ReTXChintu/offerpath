// The Docker plugin's pack build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node. It downloads the
// two JSON schemas the checks validate against, each from a pinned commit and
// checked by sha256, into pack-data/schemas/, with their licences:
//   - the Compose Specification's schema (compose-spec/compose-spec, Apache-2.0);
//   - SchemaStore's GitHub Actions workflow schema (SchemaStore/schemastore, Apache-2.0).
// To update one: change its commit, run build-packs.mjs docker, and put the new
// sha256 it prints in here.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COMPOSE = '2109aa20513b6aa60c40c994b7b1496911734187';
const SCHEMASTORE = '8fcc218aed2d6dce873937c7b43de300403fdaa2';
const raw = (repo, commit, file) => `https://raw.githubusercontent.com/${repo}/${commit}/${file}`;
const FILES = [
  {
    name: 'compose-spec.json',
    url: raw('compose-spec/compose-spec', COMPOSE, 'schema/compose-spec.json'),
    sha256: '49eb9a1e1de41315949f302f8e6221bb42acd6038977f7c0974e38596ec4cdf6',
  },
  {
    name: 'LICENSE-compose-spec.txt',
    url: raw('compose-spec/compose-spec', COMPOSE, 'LICENSE'),
    sha256: 'df2620afda09a96364f47f951a8574f9031d51ddebc80b44f1df93c7f54f8224',
  },
  {
    name: 'github-workflow.json',
    url: raw('SchemaStore/schemastore', SCHEMASTORE, 'src/schemas/json/github-workflow.json'),
    sha256: 'dc7058e3ec7d8bd25530d63120544f2b0b8331c0ca34db0ec0850fe8e8aa5560',
  },
  {
    name: 'LICENSE-schemastore.txt',
    url: raw('SchemaStore/schemastore', SCHEMASTORE, 'LICENSE'),
    sha256: 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30',
  },
];

const dir = path.join(process.cwd(), 'pack-data', 'schemas');
fs.mkdirSync(dir, { recursive: true });
for (const f of FILES) {
  let body = null;
  for (let attempt = 1; attempt <= 3 && !body; attempt++) {
    try {
      const res = await fetch(f.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      body = Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) throw new Error(`[docker pack] could not download ${f.url}: ${e.message}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  const sha = createHash('sha256').update(body).digest('hex');
  if (sha !== f.sha256)
    throw new Error(`[docker pack] ${f.name}: sha256 ${sha}, expected ${f.sha256} (${f.url})`);
  fs.writeFileSync(path.join(dir, f.name), body);
}
fs.writeFileSync(
  path.join(dir, 'NOTICE.txt'),
  [
    'compose-spec.json: the Compose Specification schema,',
    `  https://github.com/compose-spec/compose-spec (commit ${COMPOSE}), Apache License 2.0 (LICENSE-compose-spec.txt).`,
    'github-workflow.json: the GitHub Actions workflow schema from SchemaStore,',
    `  https://github.com/SchemaStore/schemastore (commit ${SCHEMASTORE}), Apache License 2.0 (LICENSE-schemastore.txt).`,
    'Both unchanged.',
    '',
  ].join('\n'),
);
// eslint-disable-next-line no-console -- a build script
console.log(`[docker pack] schemas in pack-data/schemas: ${FILES.map((f) => f.name).join(', ')}`);
