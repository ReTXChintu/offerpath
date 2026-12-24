import { readFile } from 'node:fs/promises';

export async function loadSettings() {
  const settings = JSON.parse(await readFile('./settings.json', 'utf8'));
  const legacy = require('./legacy.cjs');
  return { ...settings, legacyVersion: legacy.version, slug: legacy.slugify(settings.appName) };
}
