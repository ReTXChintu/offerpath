import type { PluginManifest } from './format';

/**
 * The plugin registry (docs/learn.md, "Plugin manager"): the plugins this
 * server offers, with their versions, sizes and files. The API builds it from
 * the built-in catalogue and the published `registry.json`
 * (scripts/playgrounds/build-registry.mjs); the Learn pages install from it.
 */

/** One OS's dependency pack: the archive on the server, its sha256 and sizes. */
export interface PackBuildView {
  file: string;
  sha256: string;
  /** Download size in bytes. */
  size: number;
  /** Unpacked size in bytes. */
  installedSize: number;
  /** Whether the server has the file. */
  available?: boolean;
}

/** A Node plugin's dependency pack: its version, the Node major it is built for, the builds by `<os>-<arch>`. */
export interface PackView {
  deps: string;
  node: number;
  builds: Record<string, PackBuildView>;
}

/** A plugin version's files as one JSON file (`path → text`), the same map the apps bundle. */
export interface BundleView {
  file: string;
  sha256: string;
  size: number;
  available?: boolean;
}

/** A step as an update needs it: its key, content hash and earlier ids. */
export interface OutlineStep {
  key: string;
  contentHash: string;
  formerIds?: string[];
}

export interface RegistryPlugin {
  manifest: PluginManifest;
  /** In this build's catalogue (its files ship with the apps). */
  builtIn: boolean;
  /** Installed for a new user. */
  default: boolean;
  /** The files for a version newer than the built-in one. */
  bundle?: BundleView;
  pack?: PackView;
  steps: OutlineStep[];
}

export interface RegistryView {
  plugins: RegistryPlugin[];
  /** The pinned Node for the desktop helper. */
  node: string | null;
}

/** semver order, enough for plugin versions: 1.10.0 > 1.9.0, a prerelease < its release. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre] = v.split('-', 2) as [string, string | undefined];
    return { nums: core.split('.').map((n) => Number(n) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (x.pre === undefined) return 1;
  if (y.pre === undefined) return -1;
  return x.pre < y.pre ? -1 : 1;
}

/** Progress as an update sees it. */
export interface ProgressForUpdate {
  stepId: string;
  status: string;
  contentHash: string;
}

export interface UpdatePlan {
  /** Rows whose step was renamed: move them to the new key (formerIds). */
  renames: { from: string; to: string }[];
  /** Passed steps whose task or checks changed: they stay passed and go to review once ("updated"). */
  review: string[];
  /** Rows whose step is gone: kept as history, no longer counted. */
  removed: string[];
}

/**
 * What an update does to a user's progress (plan 3.7): progress is keyed by
 * step, so it survives; a renamed step carries it over through `formerIds`;
 * a passed step whose content hash changed stays passed and is reviewed once.
 */
export function planUpdate(progress: ProgressForUpdate[], steps: OutlineStep[]): UpdatePlan {
  const byKey = new Map(steps.map((s) => [s.key, s]));
  const formerToKey = new Map<string, string>();
  for (const s of steps) {
    const lesson = s.key.split('/')[0];
    for (const f of s.formerIds ?? [])
      formerToKey.set(f.includes('/') ? f : `${lesson}/${f}`, s.key);
  }
  const have = new Set(progress.map((p) => p.stepId));
  const plan: UpdatePlan = { renames: [], review: [], removed: [] };
  for (const row of progress) {
    let key = row.stepId;
    if (!byKey.has(key)) {
      const to = formerToKey.get(key);
      if (to && !have.has(to)) {
        plan.renames.push({ from: key, to });
        have.add(to);
        key = to;
      } else {
        plan.removed.push(key);
        continue;
      }
    }
    const step = byKey.get(key)!;
    if (row.status === 'PASSED' && row.contentHash && row.contentHash !== step.contentHash)
      plan.review.push(key);
  }
  return plan;
}

/** The pack build for a platform (`win32-x64`), if there is one. */
export function packFor(pack: PackView | undefined, platform: string): PackBuildView | null {
  return pack?.builds[platform] ?? null;
}

/** A Node plugin installed on this desktop (the Rust side's `installed.json`). */
export interface LocalPluginView {
  pluginId: string;
  version: string;
  deps: string | null;
  packSha256: string | null;
  installedSize: number;
  installedAt: number;
}

/** The desktop's Node helper: Node installed, running, and the Node plugins on disk. */
export interface NodeHelperStatus {
  platform: string;
  supported: boolean;
  nodeInstalled: boolean;
  nodeVersion: string;
  nodeDownloadSize: number | null;
  running: { pid: number; node: string } | null;
  plugins: LocalPluginView[];
}

export interface InstallProgress {
  stage: 'node' | 'download' | 'unpack' | 'files' | 'done';
  done: number;
  total: number | null;
}

/**
 * What the desktop offers Learn for Node plugins (Tauri commands
 * `playground_*`). The web app has none: its Node plugins are read-only.
 */
export interface NodeHost {
  status(): Promise<NodeHelperStatus>;
  install(
    input: {
      pluginId: string;
      version: string;
      files: Record<string, string>;
      pack: { file: string; sha256: string; size: number; deps: string } | null;
    },
    onProgress?: (p: InstallProgress) => void,
  ): Promise<LocalPluginView>;
  remove(pluginId: string): Promise<void>;
  /** Checks one step; resolves to a CheckRun. */
  run(pluginId: string, step: Record<string, unknown>, code: string): Promise<unknown>;
  stopHelper(): Promise<void>;
}
