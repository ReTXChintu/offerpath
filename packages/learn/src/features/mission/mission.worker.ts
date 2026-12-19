import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';

import { runMission } from './engine';
import type { Mission } from './types';

/** Runs missions off the page's thread, so a slow solution never freezes it. */
const quickjs = newQuickJSWASMModuleFromVariant(variant);

interface Job {
  id: number;
  mission: Pick<Mission, 'tests' | 'silver'>;
  code: string;
}

self.onmessage = async (event: MessageEvent<Job>) => {
  const { id, mission, code } = event.data;
  try {
    self.postMessage({ id, result: runMission(await quickjs, mission, code) });
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
