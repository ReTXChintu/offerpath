import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  PageHeader,
  Panel,
  Switch,
  TagInput,
} from '@offerpath/ui';
import { useState } from 'react';

import { Spinner } from '../../components/ui';
import { learnPaths, LearnLink, useLearnNavigate } from '../../context';
import {
  formatScore,
  roomErrorMessage,
  useCreateRoom,
  useDeleteRoom,
  useRoomReady,
  useRooms,
  type RoomReady,
  type RoomSummary,
} from '../../lib/practice-room/api';
import { formatWhen } from '../../lib/when';

import { rememberLink } from './links';

/**
 * Learn → Practice room: open a room for a friend, and the past rooms.
 */
export function PracticeRoomList() {
  const rooms = useRooms();
  return (
    <div>
      <PageHeader
        eyebrow="Grow"
        title="Practice room"
        subtitle="Practise an interview with a friend in a call of Offerpath's own. You send a link; they join from their browser, no account needed, and ask you questions. You get key points while you answer, feedback after each answer, and a review at the end."
      />
      <div className="room-layout">
        <NewRoom />
        <Panel title="Your rooms">
          {rooms.isLoading ? (
            <Spinner label="Loading your rooms" />
          ) : rooms.error ? (
            <Alert
              status="error"
              title="Your rooms did not load"
              actions={
                <Button size="sm" onClick={() => void rooms.refetch()}>
                  Try again
                </Button>
              }
            >
              {roomErrorMessage(rooms.error)}
            </Alert>
          ) : (rooms.data ?? []).length === 0 ? (
            <div className="t-small">
              No rooms yet. Open one, send your friend the link, and practise.
            </div>
          ) : (
            <ul className="live-list" aria-label="Rooms">
              {(rooms.data ?? []).map((r) => (
                <RoomRow key={r.id} room={r} />
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

function RoomRow({ room }: { room: RoomSummary }) {
  const remove = useDeleteRoom();
  return (
    <li>
      <div className="live-row">
        <LearnLink to={learnPaths.practiceRoom(room.id)} className="live-row-main">
          <div className="row items-center g2">
            <span className="t-h4 truncate">{room.title}</span>
            <Badge size="sm" variant={room.status === 'OPEN' ? 'success' : 'neutral'}>
              {room.status === 'OPEN' ? 'Open' : 'Ended'}
            </Badge>
          </div>
          <div className="t-caption mt1">
            {formatWhen(room.createdAt)}
            {room.guestName ? ` · with ${room.guestName}` : ''} · {room.exchanges}{' '}
            {room.exchanges === 1 ? 'question' : 'questions'}
            {room.averageScore !== null ? ` · average ${formatScore(room.averageScore)}` : ''}
          </div>
        </LearnLink>
        <Button
          size="sm"
          variant="ghost"
          icon="trash"
          aria-label={`Delete ${room.title}`}
          loading={remove.isPending}
          onClick={() => remove.mutate(room.id)}
        />
      </div>
    </li>
  );
}

/** What's missing before a room can be made, in plain words. */
export function RoomNotReady({ ready, className }: { ready: RoomReady; className?: string }) {
  return (
    <Alert status="warning" title="A practice room can't be opened yet" className={className}>
      <ul className="room-flush">
        {ready.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {!ready.openai ? (
        <div className="mt2">
          <LearnLink to={learnPaths.aiSettings}>Open Settings → AI</LearnLink>
        </div>
      ) : null}
    </Alert>
  );
}

function NewRoom() {
  const ready = useRoomReady();
  const create = useCreateRoom();
  const navigate = useLearnNavigate();
  const [title, setTitle] = useState('');
  const [technologies, setTechnologies] = useState<string[]>([]);
  const [hints, setHints] = useState(true);
  const notReady = ready.data !== undefined && !ready.data.ready;

  return (
    <Panel title="Open a room">
      {ready.data && notReady ? <RoomNotReady ready={ready.data} className="mb3" /> : null}
      {ready.error ? (
        <Alert status="error" className="mb3">
          {roomErrorMessage(ready.error)}
        </Alert>
      ) : null}
      <form
        className="col g3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            { title, technologies, hintsEnabled: hints },
            {
              onSuccess: ({ room, link }) => {
                rememberLink(room.id, link);
                navigate(learnPaths.practiceRoom(room.id));
              },
            },
          );
        }}
      >
        <Field label="Title" hint="Optional.">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Practice room"
          />
        </Field>
        <Field label="Technologies" hint="Optional: they help the captions and the hints.">
          <TagInput
            value={technologies}
            onChange={setTechnologies}
            placeholder="React, Node.js, SQL"
            aria-label="Technologies"
          />
        </Field>
        <Switch checked={hints} onCheckedChange={setHints} aria-label="Live hints">
          Live hints while I answer (turn off to practise without hints)
        </Switch>
        {create.error ? <Alert status="error">{roomErrorMessage(create.error)}</Alert> : null}
        <div>
          <Button
            type="submit"
            variant="primary"
            icon="userPlus"
            loading={create.isPending}
            disabled={notReady || ready.isLoading}
          >
            Open the room
          </Button>
        </div>
        <div className="t-caption">
          For practice with a friend only. Your friend sees that it's an Offerpath practice room and
          that their voice is transcribed by AI before they join.
        </div>
      </form>
    </Panel>
  );
}
