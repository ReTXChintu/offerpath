import { Button, ConfirmDialog } from '@offerpath/ui';
import { useState } from 'react';

import { learnPaths, useLearnNavigate } from '../../context';
import {
  roomErrorMessage,
  useCreateRoom,
  useRoomApi,
  type RoomReady,
} from '../../lib/practice-room/api';

import { rememberLink } from './links';

/**
 * "Practise with a friend (room)" on a prep: a practice room for this prep
 * (its CV, job description and technologies steer the hints and grading).
 * When a room can't be made yet, it says what's missing.
 */
export function PractiseRoomButton({ prepId }: { prepId: string }) {
  const api = useRoomApi();
  const create = useCreateRoom();
  const navigate = useLearnNavigate();
  const [checking, setChecking] = useState(false);
  const [notReady, setNotReady] = useState<RoomReady | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onClick = async () => {
    setError(null);
    setChecking(true);
    try {
      const ready = await api.ready();
      if (!ready.ready) {
        setNotReady(ready);
        return;
      }
      const { room, link } = await create.mutateAsync({ prepId });
      rememberLink(room.id, link);
      navigate(learnPaths.practiceRoom(room.id));
    } catch (e) {
      setError(roomErrorMessage(e));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <Button icon="userPlus" loading={checking || create.isPending} onClick={() => void onClick()}>
        Practise with a friend (room)
      </Button>
      {error ? (
        <span className="t-caption text-error" role="alert">
          {error}
        </span>
      ) : null}
      <ConfirmDialog
        open={notReady !== null}
        onOpenChange={(open) => {
          if (!open) setNotReady(null);
        }}
        title="A practice room can't be opened yet"
        description={(notReady?.reasons ?? []).join(' ')}
        confirmLabel={notReady && !notReady.openai ? 'Open Settings → AI' : 'OK'}
        onConfirm={() => {
          const needsKey = notReady && !notReady.openai;
          setNotReady(null);
          if (needsKey) navigate(learnPaths.aiSettings);
        }}
      />
    </>
  );
}
