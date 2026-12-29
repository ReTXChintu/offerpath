import {
  compareVersions,
  loadPlugin,
  type InstallProgress,
  type InstalledPluginView,
  type NodeHelperStatus,
  type RegistryPlugin,
  type RegistryView,
  type LearnSummary,
  type Plugin,
  type StepEventInput,
  type StepEventReply,
  type StepEventType,
  type StepProgressView,
} from '@offerpath/playgrounds';
import {
  catalogue,
  defaultPluginIds,
  loadBuiltInFiles,
  requiredPluginIds,
  type CataloguePlugin,
} from '@offerpath/plugins';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { describeError } from '../../components/AiOffline';
import { useApi, useLearnClient } from '../../context';
import { ApiError } from '../../lib/api';

import { useLearnDeps } from './deps';
import { importOldMissionMedals } from './old-medals';

/** Learn's queries (docs/learn.md). Plugin files are local; progress lives on the server. */
export const learnKeys = {
  summary: ['learn', 'summary'] as const,
  registry: ['learn', 'registry'] as const,
  node: ['learn', 'node-helper'] as const,
  plugin: (id: string) => ['learn', 'plugin', id] as const,
};

/** The device's IANA zone, so the server counts the right learning day. */
export function deviceZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

export function useLearnSummary(options: { enabled?: boolean } = {}): UseQueryResult<LearnSummary> {
  const api = useApi();
  return useQuery({
    enabled: options.enabled ?? true,
    queryKey: learnKeys.summary,
    queryFn: async () => {
      // Medals the old missions kept in this browser go to the account once.
      await importOldMissionMedals(api);
      const tz = deviceZone();
      return api<LearnSummary>(`/playgrounds/summary${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`);
    },
    staleTime: 30_000,
  });
}

/** Every plugin this build knows (the built-in catalogue). */
export function useCatalogue(): CataloguePlugin[] {
  return catalogue;
}

/**
 * The ids of installed plugins: the defaults until the user installs or
 * removes one. Required plugins (the daily missions) are always there.
 */
export function installedIds(summary: LearnSummary | undefined): Set<string> {
  if (!summary || summary.installed === null)
    return new Set([...requiredPluginIds, ...defaultPluginIds]);
  return new Set([...requiredPluginIds, ...summary.installed.map((p) => p.pluginId)]);
}

/** A plugin Today relies on (the daily missions): it can't be removed. */
export const isRequiredPlugin = (pluginId: string) => requiredPluginIds.includes(pluginId);

/** One plugin's files, loaded on demand and checked against the format. */
export function usePlugin(pluginId: string): UseQueryResult<Plugin | null> {
  const deps = useLearnDeps();
  const api = useApi();
  // A version published after this build comes from the registry as one JSON bundle.
  const registry = useRegistry();
  const bundle = registry.data.plugins.find((p) => p.manifest.id === pluginId)?.bundle?.file;
  return useQuery({
    queryKey: [...learnKeys.plugin(pluginId), bundle ?? 'built-in'],
    queryFn: async () => {
      const files = bundle
        ? await api<Record<string, string>>(`/playgrounds/files/${bundle}`)
        : await deps.loadFiles(pluginId);
      return files ? loadPlugin(files) : null;
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

/** Progress by `lessonId/stepId` for one plugin. */
export function progressMap(
  summary: LearnSummary | undefined,
  pluginId: string,
): Map<string, StepProgressView> {
  return new Map(
    (summary?.progress ?? []).filter((p) => p.pluginId === pluginId).map((p) => [p.stepId, p]),
  );
}

export function useProgressMap(pluginId: string): Map<string, StepProgressView> {
  const summary = useLearnSummary();
  return useMemo(() => progressMap(summary.data, pluginId), [summary.data, pluginId]);
}

type EventReply = StepEventReply;

/** Merges one event's reply into the cached summary, so every Learn page updates at once. */
export function mergeEvent(summary: LearnSummary, reply: EventReply): LearnSummary {
  const progress = summary.progress.filter(
    (p) => !(p.pluginId === reply.progress.pluginId && p.stepId === reply.progress.stepId),
  );
  const days = summary.days.map((d) => (d.date === reply.today.date ? reply.today : d));
  return {
    ...summary,
    progress: [reply.progress, ...progress],
    today: reply.today.date === summary.today.date ? reply.today : summary.today,
    days,
    streak: reply.streak,
  };
}

/**
 * Sends START, CHECK, HINT, SOLUTION and PASS for one step. Failures are
 * quiet: progress is best effort. `onReply` gets the API's answer (a PASS on
 * a step with medals says which medal it won).
 */
export function useStepEvents(plugin: Plugin | null | undefined, stepKey: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: StepEventInput) => {
      const [lessonId, stepId] = stepKey.split('/');
      return api<EventReply>(
        `/playgrounds/${encodeURIComponent(plugin!.manifest.id)}/steps/${encodeURIComponent(lessonId!)}/${encodeURIComponent(stepId!)}/events`,
        { method: 'POST', body: input },
      );
    },
    onSuccess: (reply, input) => {
      queryClient.setQueryData<LearnSummary>(learnKeys.summary, (old) =>
        old ? mergeEvent(old, reply) : old,
      );
      // A pass can add or move a review item, in Learn and in the Review queue.
      if (input.type === 'PASS') {
        void queryClient.invalidateQueries({ queryKey: learnKeys.summary });
        void queryClient.invalidateQueries({ queryKey: ['review', 'queue'] });
      }
    },
  });
  const { mutate } = mutation;
  return useCallback(
    (
      type: StepEventType,
      extra: {
        ms?: number;
        failedChecks?: string[];
        contentHash: string;
        attempt?: StepEventInput['attempt'];
        medal?: StepEventInput['medal'];
      },
      onReply?: (reply: EventReply) => void,
    ) => {
      if (!plugin) return;
      mutate(
        {
          type,
          pluginVersion: plugin.manifest.version,
          tz: deviceZone(),
          ...extra,
        },
        onReply ? { onSuccess: onReply } : undefined,
      );
    },
    [mutate, plugin],
  );
}

/** "Give me another one": another daily mission for today, kept on the account. */
export function useSwapMission() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<{ mission: string | null }>('/playgrounds/mission/swap', {
        method: 'POST',
        body: { tz: deviceZone() },
      }),
    onSuccess: ({ mission }) => {
      queryClient.setQueryData<LearnSummary>(learnKeys.summary, (old) =>
        old ? { ...old, mission } : old,
      );
    },
  });
}

export function useSetGoal() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (minutes: number) =>
      api<{ minutes: number }>('/playgrounds/goal', { method: 'PUT', body: { minutes } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: learnKeys.summary }),
  });
}

/**
 * The plugin registry (`GET /playgrounds/catalogue`): latest versions, packs
 * and sizes. Without it (an older server, offline) the built-in catalogue stands in.
 */
export function useRegistry(): { data: RegistryView; isLoading: boolean } {
  const api = useApi();
  const q = useQuery({
    queryKey: learnKeys.registry,
    queryFn: () => api<RegistryView>('/playgrounds/catalogue'),
    staleTime: 5 * 60_000,
  });
  const fallback = useMemo<RegistryView>(
    () => ({
      node: null,
      plugins: catalogue.map((p) => ({
        manifest: p.manifest,
        builtIn: true,
        default: defaultPluginIds.includes(p.manifest.id),
        ...(p.pack ? { pack: p.pack } : {}),
        steps: [],
      })),
    }),
    [],
  );
  return { data: q.data ?? fallback, isLoading: q.isLoading };
}

/** The desktop's Node helper and the Node plugins on this computer; null on the web. */
export function useNodeStatus(): UseQueryResult<NodeHelperStatus | null> {
  const host = useLearnClient().playgrounds;
  return useQuery({
    queryKey: learnKeys.node,
    queryFn: () => (host ? host.status() : Promise.resolve(null)),
    staleTime: 10_000,
  });
}

/** A plugin version's files: the registry's newer bundle when there is one, else the built-in. */
async function filesFor(
  api: ReturnType<typeof useApi>,
  plugin: RegistryPlugin,
): Promise<Record<string, string>> {
  if (plugin.bundle) return api<Record<string, string>>(`/playgrounds/files/${plugin.bundle.file}`);
  const files = await loadBuiltInFiles(plugin.manifest.id);
  if (!files) throw new Error(`${plugin.manifest.title} has no files in this app.`);
  return files;
}

/** Whether a Node plugin on this desktop is behind the registry. */
export function needsUpdate(
  plugin: RegistryPlugin,
  installed: InstalledPluginView | undefined,
  local: NodeHelperStatus | null | undefined,
): boolean {
  const v = plugin.manifest.version;
  if (installed && compareVersions(v, installed.version) > 0) return true;
  const mine = local?.plugins.find((p) => p.pluginId === plugin.manifest.id);
  return !!mine && compareVersions(v, mine.version) > 0;
}

/** One plugin being installed or removed, or why that did not work. */
export interface InstallState {
  busy: 'install' | 'remove' | null;
  progress: InstallProgress | null;
  error: string | null;
}

const INSTALLS = ['learn', 'installs'] as const;
type Installs = Record<string, InstallState>;

/** Why an install failed, in the installer's own words (a download, the disk) or the server's. */
function installError(e: unknown): string {
  if (e instanceof ApiError) return describeError(e);
  return e instanceof Error && e.message ? e.message : describeError(e);
}

/**
 * Install, update and remove: the account's list on the server and, for a
 * Node plugin on the desktop, its files and dependency pack on this computer
 * (with progress). Every Install and Add button in Learn uses this, so none
 * only marks a plugin as installed. The state is shared between the pages:
 * a long download goes on, and still shows, after moving to another one.
 * Removing keeps progress.
 */
export function usePluginActions() {
  const api = useApi();
  const host = useLearnClient().playgrounds;
  const queryClient = useQueryClient();
  const registry = useRegistry().data;
  const { data: installs = {} } = useQuery<Installs>({
    queryKey: INSTALLS,
    queryFn: () => queryClient.getQueryData<Installs>(INSTALLS) ?? {},
    initialData: {},
    staleTime: Infinity,
    gcTime: Infinity,
  });

  const act = async (pluginId: string, install: boolean): Promise<void> => {
    const set = (state: InstallState) =>
      queryClient.setQueryData<Installs>(INSTALLS, (old) => ({ ...old, [pluginId]: state }));
    const busy = install ? 'install' : 'remove';
    if (queryClient.getQueryData<Installs>(INSTALLS)?.[pluginId]?.busy) return;
    set({ busy, progress: null, error: null });
    try {
      const plugin = registry.plugins.find((p) => p.manifest.id === pluginId);
      if (host && plugin?.manifest.runtime.kind === 'node') {
        if (install) {
          const { platform } = await host.status();
          const build = plugin.pack?.builds[platform];
          if (plugin.pack && !build)
            throw new Error(
              `${plugin.manifest.title} has no dependency pack for this computer yet.`,
            );
          const files = await filesFor(api, plugin);
          await host.install(
            {
              pluginId,
              version: plugin.manifest.version,
              files,
              pack: build
                ? {
                    file: build.file,
                    sha256: build.sha256,
                    size: build.size,
                    deps: plugin.pack!.deps,
                  }
                : null,
            },
            (progress) => set({ busy, progress, error: null }),
          );
        } else {
          await host.remove(pluginId);
        }
      }
      const installed = await api<InstalledPluginView[]>(
        `/playgrounds/installed/${encodeURIComponent(pluginId)}`,
        { method: install ? 'POST' : 'DELETE' },
      );
      queryClient.setQueryData<LearnSummary>(learnKeys.summary, (old) =>
        old ? { ...old, installed } : old,
      );
      // A newer version may change the steps' progress (review "updated").
      void queryClient.invalidateQueries({ queryKey: learnKeys.summary });
      set({ busy: null, progress: null, error: null });
    } catch (e) {
      set({ busy: null, progress: null, error: installError(e) });
    }
    void queryClient.invalidateQueries({ queryKey: learnKeys.node });
    void queryClient.invalidateQueries({ queryKey: learnKeys.plugin(pluginId) });
  };
  return {
    install: (pluginId: string) => void act(pluginId, true),
    remove: (pluginId: string) => void act(pluginId, false),
    state: (pluginId: string): InstallState =>
      installs[pluginId] ?? { busy: null, progress: null, error: null },
  };
}
