import { stat, readFile } from 'node:fs/promises';
import path from 'node:path';

import { Inject, Injectable, Optional } from '@nestjs/common';
import type { AppConfig } from '@offerpath/config';
import {
  compareVersions,
  type BundleView,
  type OutlineStep,
  type PackView,
  type PluginManifest,
  type RegistryPlugin,
  type RegistryView,
} from '@offerpath/playgrounds';
import { catalogue, defaultPluginIds } from '@offerpath/plugins';

import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';

/** A published plugin version, as scripts/playgrounds/build-registry.mjs writes it. */
interface PublishedPlugin {
  manifest: PluginManifest;
  bundle?: BundleView;
  pack?: PackView;
  steps: OutlineStep[];
}

interface PublishedRegistry {
  node?: string;
  plugins: PublishedPlugin[];
}

/** Archive and bundle names on the server: plain names, never paths. */
export const FILE_NAME = /^[a-z0-9][a-z0-9._-]*\.(tar\.gz|json)$/;

const stepsOf = (p: (typeof catalogue)[number]): OutlineStep[] =>
  p.lessons.flatMap((l) =>
    l.steps.map((s) => ({
      key: s.key,
      contentHash: s.contentHash,
      ...(s.formerIds?.length ? { formerIds: s.formerIds } : {}),
    })),
  );

/**
 * Learn's plugin registry (docs/learn.md, "Plugin manager"): the built-in
 * catalogue, plus what was published to `PLAYGROUNDS_DIR` (a `registry.json`,
 * the dependency packs per OS and the bundles of newer plugin versions). A
 * published version newer than the built-in one wins. Files are served from
 * that folder, publicly, like the app builds: they are not secret.
 */
@Injectable()
export class PlaygroundRegistryService {
  readonly dir: string | null;
  private cache: { mtime: number; data: PublishedRegistry } | null = null;

  constructor(@Optional() @Inject(APP_CONFIG) config?: AppConfig) {
    const dir = config?.env?.PLAYGROUNDS_DIR;
    this.dir = dir && config?.repoRoot ? path.resolve(config.repoRoot, dir) : null;
  }

  private async published(): Promise<PublishedRegistry> {
    if (!this.dir) return { plugins: [] };
    const file = path.join(this.dir, 'registry.json');
    try {
      const { mtimeMs } = await stat(file);
      if (this.cache?.mtime === mtimeMs) return this.cache.data;
      const data = JSON.parse(await readFile(file, 'utf8')) as PublishedRegistry;
      this.cache = { mtime: mtimeMs, data: { node: data.node, plugins: data.plugins ?? [] } };
      return this.cache.data;
    } catch {
      return { plugins: [] };
    }
  }

  /** Whether the server has a published file. */
  async has(name: string): Promise<boolean> {
    const full = this.filePath(name);
    if (!full) return false;
    try {
      return (await stat(full)).isFile();
    } catch {
      return false;
    }
  }

  /** A published file's path, or null for a name that isn't a plain file name. */
  filePath(name: string): string | null {
    if (!this.dir || !FILE_NAME.test(name)) return null;
    return path.join(this.dir, name);
  }

  /** Every plugin and its latest version, sizes and files. */
  async view(): Promise<RegistryView> {
    const published = await this.published();
    const byId = new Map<string, RegistryPlugin>();
    for (const p of catalogue) {
      byId.set(p.manifest.id, {
        manifest: p.manifest,
        builtIn: true,
        default: defaultPluginIds.includes(p.manifest.id),
        ...(p.pack ? { pack: p.pack as PackView } : {}),
        steps: stepsOf(p),
      });
    }
    for (const p of published.plugins) {
      const id = p.manifest.id;
      const built = byId.get(id);
      if (built && compareVersions(p.manifest.version, built.manifest.version) < 0) continue;
      const newer = !built || compareVersions(p.manifest.version, built.manifest.version) > 0;
      byId.set(id, {
        manifest: p.manifest,
        builtIn: !!built && !newer,
        default: defaultPluginIds.includes(id),
        ...(newer && p.bundle ? { bundle: p.bundle } : {}),
        ...((p.pack ?? built?.pack) ? { pack: p.pack ?? built?.pack } : {}),
        steps: p.steps?.length ? p.steps : (built?.steps ?? []),
      });
    }
    const plugins = await Promise.all(
      [...byId.values()].map(async (p) => {
        if (p.pack) {
          const builds = Object.fromEntries(
            await Promise.all(
              Object.entries(p.pack.builds).map(
                async ([k, b]) => [k, { ...b, available: await this.has(b.file) }] as const,
              ),
            ),
          );
          p = { ...p, pack: { ...p.pack, builds } };
        }
        if (p.bundle)
          p = { ...p, bundle: { ...p.bundle, available: await this.has(p.bundle.file) } };
        return p;
      }),
    );
    return { plugins, node: published.node ?? null };
  }

  async find(pluginId: string): Promise<RegistryPlugin | null> {
    return (await this.view()).plugins.find((p) => p.manifest.id === pluginId) ?? null;
  }
}
