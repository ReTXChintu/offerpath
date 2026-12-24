import {
  loadPlugin,
  type InstalledPluginView,
  type LearnSummary,
  type Plugin,
  type StepEventInput,
  type StepEventType,
  type StepProgressView,
  type StudyDayView,
} from '@offerpath/playgrounds';
import { catalogue, type CataloguePlugin } from '@offerpath/plugins';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { useApi } from '../../context';

import { useLearnDeps } from './deps';

/** Learn's queries (docs/learn.md). Plugin files are local; progress lives on the server. */
export const learnKeys = {
  summary: ['learn', 'summary'] as const,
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

export function useLearnSummary(): UseQueryResult<LearnSummary> {
  const api = useApi();
  return useQuery({
    queryKey: learnKeys.summary,
    queryFn: () => {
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

/** The ids of installed plugins: the built-ins until the user installs or removes one. */
export function installedIds(summary: LearnSummary | undefined): Set<string> {
  if (!summary || summary.installed === null) return new Set(catalogue.map((p) => p.manifest.id));
  return new Set(summary.installed.map((p) => p.pluginId));
}

/** One plugin's files, loaded on demand and checked against the format. */
export function usePlugin(pluginId: string): UseQueryResult<Plugin | null> {
  const deps = useLearnDeps();
  return useQuery({
    queryKey: learnKeys.plugin(pluginId),
    queryFn: async () => {
      const files = await deps.loadFiles(pluginId);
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

interface EventReply {
  progress: StepProgressView;
  today: StudyDayView;
  streak: LearnSummary['streak'];
}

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

/** Sends START, CHECK, HINT, SOLUTION and PASS for one step. Failures are quiet: progress is best effort. */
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
      // A pass can add or move a review item.
      if (input.type === 'PASS')
        void queryClient.invalidateQueries({ queryKey: learnKeys.summary });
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
      },
    ) => {
      if (!plugin) return;
      mutate({
        type,
        pluginVersion: plugin.manifest.version,
        tz: deviceZone(),
        ...extra,
      });
    },
    [mutate, plugin],
  );
}

export function useInstall() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pluginId, install }: { pluginId: string; install: boolean }) =>
      api<InstalledPluginView[]>(`/playgrounds/installed/${encodeURIComponent(pluginId)}`, {
        method: install ? 'POST' : 'DELETE',
      }),
    onSuccess: (installed) => {
      queryClient.setQueryData<LearnSummary>(learnKeys.summary, (old) =>
        old ? { ...old, installed } : old,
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
