import { Button } from '@offerpath/ui';

import { learnPaths, useLearnNavigate } from '../../context';
import { chooseCallPrep } from '../../lib/practice-call';

import { usePracticeCallDeps } from './deps';

/**
 * "Practise on a call" on a prep: opens Practice call's setup with this
 * prep chosen (its job description and the CV guide the feedback). Only
 * where the app can hear a call (the desktop).
 */
export function PractiseOnCallButton({ prepId }: { prepId: string }) {
  const { audio } = usePracticeCallDeps();
  const navigate = useLearnNavigate();
  if (!audio) return null;
  return (
    <Button
      icon="volume"
      onClick={() => {
        chooseCallPrep(prepId);
        navigate(learnPaths.practiceCalls);
      }}
    >
      Practise on a call
    </Button>
  );
}
