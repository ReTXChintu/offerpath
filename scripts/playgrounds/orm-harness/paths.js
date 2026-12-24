// The ORM plugin's paths (replaces the playground's src/paths.js). The Node
// helper sets OFFERPATH_PLUGIN_ROOT (the folder with the dependency pack) and
// OFFERPATH_PLUGIN_CONTENT (the plugin's files); the pack's build step
// (deps/build.mjs) made the template databases in <root>/pack-data/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = process.env.OFFERPATH_PLUGIN_ROOT ?? path.resolve(HERE, '..');
export const DATA = path.join(ROOT, 'pack-data');
export const RUNS = process.cwd();
export const BUILD = path.join(HERE, 'compiled');
export const PRISMA_TEMPLATE = path.join(DATA, 'template-prisma.db');
export const SQL_TEMPLATE = path.join(DATA, 'template-sql.db');
export const PRISMA_CLI = path.join(ROOT, 'node_modules', 'prisma', 'build', 'index.js');
// SQLite URLs work best with forward slashes on Windows.
export const fwd = (p) => p.replace(/\\/g, '/');
