import { Button, PageHeader, Panel } from '@offerpath/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { learnPaths, LearnLink } from '../../context';
import {
  formatScore,
  roomErrorMessage,
  roomKeys,
  useRoom,
  useRoomApi,
  type RoomExchange,
  type RoomView,
} from '../../lib/practice-room/api';
import { formatWhen } from '../../lib/when';

import { PracticeReport } from '../practice-report/PracticeReport';
import { fromRoomExchanges } from '../practice-report/report';

import { HintShownBadge } from './parts';

/**
 * The after-call review: every question with the user's answer, its score,
 * line-by-line corrections and a stronger answer; the weakest topics; and,
 * for a room linked to a prep, a button to add each question to the prep's
 * practice questions.
 */
export function RoomReview({ room }: { room: RoomView }) {
  // Answers given at the very end are still being graded: look again until they are.
  const grading = room.exchanges.some((e) => e.answer && e.score === null);
  useRoom(room.id, grading ? 4_000 : false);

  const graded = room.exchanges.filter((e) => e.score !== null);
  const average =
    graded.length > 0
      ? Math.round((graded.reduce((a, e) => a + (e.score ?? 0), 0) / graded.length) * 10) / 10
      : null;

  return (
    <div>
      <PageHeader
        eyebrow="Practice room review"
        title={room.title}
        subtitle={`${formatWhen(room.createdAt)}${room.guest.name ? ` · with ${room.guest.name}` : ''}`}
        actions={
          <LearnLink to={learnPaths.practiceRooms} className="btn btn-secondary">
            All practice rooms
          </LearnLink>
        }
      />
      <div className="room-layout">
        <div className="col g4">
          <Panel title="Summary">
            <div className="room-summary">
              <div>
                <div className="t-eyebrow">Questions</div>
                <div className="t-h2">{room.exchanges.length}</div>
              </div>
              <div>
                <div className="t-eyebrow">Average</div>
                <div className="t-h2">{formatScore(average)}</div>
              </div>
              <div>
                <div className="t-eyebrow">With hints</div>
                <div className="t-h2">{room.exchanges.filter((e) => e.hintShown).length}</div>
              </div>
            </div>
            {grading ? (
              <div className="t-caption mt2">Some answers are still being graded…</div>
            ) : null}
          </Panel>
          <Panel title="Weakest topics">
            {room.weakestTopics.length === 0 ? (
              <div className="t-small">
                {graded.length === 0
                  ? 'Nothing graded yet.'
                  : 'No weak topics: every topic averaged 7 or more.'}
              </div>
            ) : (
              <ul className="room-weak">
                {room.weakestTopics.map((t) => (
                  <li key={t.topic}>
                    <span className="t-h4">{t.topic}</span>
                    <span className="t-small">
                      {formatScore(t.averageScore)} over {t.questions}{' '}
                      {t.questions === 1 ? 'question' : 'questions'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel title="Questions and answers">
          {room.exchanges.length === 0 ? (
            <div className="t-small">No questions were asked in this room.</div>
          ) : (
            <PracticeReport
              items={fromRoomExchanges(room.exchanges)}
              label="Questions and answers"
              actions={(item) => {
                const exchange = room.exchanges.find((e) => `room-${e.id}` === item.id);
                if (!exchange) return null;
                return (
                  <>
                    <HintShownBadge shown={exchange.hintShown} />
                    {room.prepId ? <AddToPrep room={room} exchange={exchange} /> : null}
                  </>
                );
              }}
            />
          )}
        </Panel>
      </div>
    </div>
  );
}

/** "Add to prep questions": the question joins the linked prep's practice questions. */
function AddToPrep({ room, exchange }: { room: RoomView; exchange: RoomExchange }) {
  const api = useRoomApi();
  const qc = useQueryClient();
  const add = useMutation({
    mutationFn: () => api.addToPrep(room.id, exchange.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: roomKeys.room(room.id) }),
  });
  const added = !!exchange.prepQuestionId || add.isSuccess;
  return (
    <>
      <Button
        size="sm"
        icon={added ? 'check' : 'plus'}
        disabled={added || exchange.keyPoints.length === 0}
        loading={add.isPending}
        onClick={() => add.mutate()}
      >
        {added ? 'Added to the prep' : 'Add to prep questions'}
      </Button>
      {add.error ? (
        <span className="t-caption text-error" role="alert">
          {roomErrorMessage(add.error)}
        </span>
      ) : null}
    </>
  );
}
