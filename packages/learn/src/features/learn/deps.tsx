import type { Plugin } from '@offerpath/playgrounds';
import {
  createRunner,
  type PluginRunner,
  type RunnerOptions,
} from '@offerpath/playgrounds/browser';
import { loadBuiltInFiles } from '@offerpath/plugins';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

/** What Learn needs from outside React: plugin files and code runners (tests pass fakes). */
export interface LearnDeps {
  loadFiles(pluginId: string): Promise<Record<string, string> | null>;
  createRunner(plugin: Plugin, options: RunnerOptions): PluginRunner | null;
}

const defaults: LearnDeps = {
  loadFiles: loadBuiltInFiles,
  createRunner,
};

const DepsContext = createContext<LearnDeps>(defaults);

export function LearnDepsProvider({
  deps,
  children,
}: {
  deps: Partial<LearnDeps>;
  children: ReactNode;
}) {
  const { loadFiles, createRunner: create } = deps;
  const value = useMemo(
    () => ({
      loadFiles: loadFiles ?? defaults.loadFiles,
      createRunner: create ?? defaults.createRunner,
    }),
    [loadFiles, create],
  );
  return <DepsContext.Provider value={value}>{children}</DepsContext.Provider>;
}

export function useLearnDeps(): LearnDeps {
  return useContext(DepsContext);
}
