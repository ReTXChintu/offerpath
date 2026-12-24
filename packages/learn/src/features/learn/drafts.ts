/** What was typed in a step and not yet passed stays on this device (docs/learn.md). */
const PREFIX = 'offerpath.learn.draft.';

const keyOf = (pluginId: string, stepKey: string) => `${PREFIX}${pluginId}.${stepKey}`;

export function readDraft(pluginId: string, stepKey: string): string | null {
  try {
    return window.localStorage.getItem(keyOf(pluginId, stepKey));
  } catch {
    return null;
  }
}

export function writeDraft(pluginId: string, stepKey: string, code: string | null) {
  try {
    if (code === null) window.localStorage.removeItem(keyOf(pluginId, stepKey));
    else window.localStorage.setItem(keyOf(pluginId, stepKey), code);
  } catch {
    // Storage full or blocked: the draft is only lost on reload.
  }
}
