import { Spinner } from '@offerpath/ui';
import { useEffect } from 'react';

import { useLearnNavigate } from '../../context';

import { missionPath } from './MissionCard';

/**
 * `/mission/:missionId`, the old mission page: missions are steps of the
 * missions plugin now, so the old URL opens the mission's step
 * (`/learn/missions/<mission>/mission`).
 */
export function MissionRedirect({ missionId }: { missionId: string }) {
  const navigate = useLearnNavigate();
  useEffect(() => {
    navigate(missionPath(`${missionId}/mission`), { replace: true });
  }, [navigate, missionId]);
  return <Spinner />;
}
