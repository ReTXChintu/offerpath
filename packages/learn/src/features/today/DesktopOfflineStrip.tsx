import { OfflineStrip } from '@offerpath/ui';
import type { ReactNode } from 'react';

import { useDesktopStatus } from '../../lib/plan';

/** The strip's headline. */
export const DESKTOP_OFFLINE_TITLE = 'Your desktop is offline.';
/** What still works and what waits (the redesign's web Today). */
export const DESKTOP_OFFLINE_DETAIL =
  'Learning, review and approvals work here. AI grading and the job hunt wait for it, unless your own AI key answers.';

/**
 * The strip under the web app's top menu while the desktop is offline (the
 * redesign): what works here and what waits. Says nothing while the status is
 * loading or the desktop is there. `action` is a link at its right (e.g. to
 * what waits for the desktop).
 */
export function DesktopOfflineStrip({ action }: { action?: ReactNode }) {
  const { data } = useDesktopStatus();
  if (!data || data.online) return null;
  return (
    <OfflineStrip title={DESKTOP_OFFLINE_TITLE} action={action}>
      {DESKTOP_OFFLINE_DETAIL}
    </OfflineStrip>
  );
}
