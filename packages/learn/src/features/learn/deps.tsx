import type { Plugin } from '@offerpath/playgrounds';
import {
  acquireTailwind,
  createRunner,
  type PluginRunner,
  type RunnerOptions,
  type TailwindService,
} from '@offerpath/playgrounds/browser';
import { loadBuiltInFiles } from '@offerpath/plugins';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** What Learn needs from outside React: plugin files and code runners (tests pass fakes). */
export interface LearnDeps {
  loadFiles(pluginId: string): Promise<Record<string, string> | null>;
  createRunner(plugin: Plugin, options: RunnerOptions): PluginRunner | null;
  /** The Tailwind compiler for a live preview (shared with the runner; `release()` it). */
  acquireTailwind(): TailwindService;
}

const defaults: LearnDeps = {
  loadFiles: loadBuiltInFiles,
  createRunner,
  acquireTailwind,
};

const DepsContext = createContext<LearnDeps>(defaults);

export function LearnDepsProvider({
  deps,
  children,
}: {
  deps: Partial<LearnDeps>;
  children: ReactNode;
}) {
  const { loadFiles, createRunner: create, acquireTailwind: tailwind } = deps;
  const value = useMemo(
    () => ({
      loadFiles: loadFiles ?? defaults.loadFiles,
      createRunner: create ?? defaults.createRunner,
      acquireTailwind: tailwind ?? defaults.acquireTailwind,
    }),
    [loadFiles, create, tailwind],
  );
  return <DepsContext.Provider value={value}>{children}</DepsContext.Provider>;
}

export function useLearnDeps(): LearnDeps {
  return useContext(DepsContext);
}
