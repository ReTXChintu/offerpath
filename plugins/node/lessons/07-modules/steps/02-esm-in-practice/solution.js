import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

export async function loadSettings() {
  const settings = JSON.parse(await readFile(join(import.meta.dirname, 'settings.json'), 'utf8'));
  const legacy = require('./legacy.cjs');
  return { ...settings, legacyVersion: legacy.version, slug: legacy.slugify(settings.appName) };
}
