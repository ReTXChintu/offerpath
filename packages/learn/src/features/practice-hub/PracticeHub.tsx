import {
  Alert,
  Badge,
  Button,
  Field,
  Icon,
  PageLayout,
  ScoreChip,
  SegmentedControl,
  Select,
  SidePanel,
  type IconName,
} from '@offerpath/ui';
import { useMemo, useState, type ReactNode } from 'react';

import { Spinner } from '../../components/ui';
import {
  learnPaths,
  LearnLink,
  useLearnNavigate,
  useSurface,
  type PracticeChoice,
  type PracticeMinutes,
} from '../../context';
import { useInterviewPreps, useMockInterviews } from '../../lib/interview-prep';
import { useLivePractices } from '../../lib/live-practice';
import { usePracticeCalls } from '../../lib/practice-call';
import { useRoomReady, useRooms } from '../../lib/practice-room/api';
import { formatWhen } from '../../lib/when';
import { LivePracticeSetup } from '../live-practice/LivePracticeList';
import { PracticeCallSetup } from '../practice-call/PracticeCallList';
import { PractiseRoomButton } from '../practice-room/PractiseRoomButton';
import { VoiceInterviewSetup } from '../voice-interview/VoiceInterviewSetup';

/** One past practice of any kind, for the list. */
export interface PastPractice {
  id: string;
  kind: 'ai-voice' | 'ai-typed' | 'call' | 'link' | 'room';
  title: string;
  /** The interview prep it was for, when there was one. */
  prepId: string | null;
  at: string;
  /** Out of 10. */
  score: number | null;
  detail: string;
  path: string;
}

const KIND_LABEL: Record<PastPractice['kind'], string> = {
  'ai-voice': 'AI · voice',
  'ai-typed': 'AI · typed',
  call: 'WhatsApp or Teams call',
  link: 'Friend by link',
  room: 'Same room',
};

const PAGE = 20;

/** Who asks the questions: the hub's first question, one card per way to practise. */
type Who = 'ai' | 'call' | 'link' | 'room';

const LENGTHS: readonly { value: `${PracticeMinutes}`; label: string }[] = [
  { value: '5', label: '5 min' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
];

/** About how many questions a friend asks in each length (they set the pace). */
const FRIEND_QUESTIONS: Record<PracticeMinutes, number> = { 5: 3, 15: 8, 30: 15 };

/**
 * Interviews → Practice (docs/mock-interview.md, "The Practice hub"): two
 * questions, then talk. **Who asks** (Offerpath AI with voice and camera, a
 * WhatsApp or Teams call, a friend by link, or a friend in the same room)
 * and **how long** (5, 15 or 30 minutes). Every way ends in the same report,
 * and answers under 6 go to Review. Recent reports of every kind below.
 */
export function PracticeHub({
  initialPrepId = null,
  initialWith = null,
  initialMinutes = null,
  practiceRoom = false,
}: {
  initialPrepId?: string | null;
  initialWith?: string | null;
  initialMinutes?: string | number | null;
  /** Whether this app has the practice room (`/practice-room`) yet. */
  practiceRoom?: boolean;
}) {
  return (
    <PageLayout
      className="practice-hub"
      eyebrow="Interviews"
      title="Practise speaking"
      subtitle="Two choices, then talk. Every way ends with the same report, and answers under 6 go to Review. Everything here is for practice, never for a real interview."
    >
      <PracticeStart
        initialPrepId={initialPrepId}
        initialWith={initialWith}
        initialMinutes={initialMinutes}
        practiceRoom={practiceRoom}
      />
      <div className="practice-hub-bottom">
        <PastPracticeList />
      </div>
    </PageLayout>
  );
}

/**
 * The two-question start, shared by the hub and the interview workspace's
 * Practice tab (which fixes the interview: `fixedPrepId`). The address keeps
 * the choices (`?with=`, `?minutes=`, `?prepId=`) on the hub.
 */
export function PracticeStart({
  initialPrepId = null,
  initialWith = null,
  initialMinutes = null,
  practiceRoom = false,
  fixedPrepId = null,
}: {
  initialPrepId?: string | null;
  initialWith?: string | null;
  initialMinutes?: string | number | null;
  practiceRoom?: boolean;
  /** The workspace's own interview: no picker, and the address is the workspace's. */
  fixedPrepId?: string | null;
}) {
  const preps = useInterviewPreps();
  const surface = useSurface();
  const navigate = useLearnNavigate();
  const room = useRoomReady();
  const [prepId, setPrepId] = useState<string>(fixedPrepId ?? initialPrepId ?? '');
  const [who, setWho] = useState<Who | null>(parseWho(initialWith));
  const [minutes, setMinutes] = useState<PracticeMinutes>(parseMinutes(initialMinutes));
  // A link to the hub while it's open (an old entry point, a workspace's
  // "Practise") changes the address: follow it.
  const [seen, setSeen] = useState({ prepId: initialPrepId, with: initialWith });
  if (!fixedPrepId && (seen.prepId !== initialPrepId || seen.with !== initialWith)) {
    setSeen({ prepId: initialPrepId, with: initialWith });
    setPrepId(initialPrepId ?? '');
    setWho(parseWho(initialWith));
  }
  const readyPreps = (preps.data ?? []).filter((p) => p.status === 'READY');
  const chosenPrep = prepId || null;
  // A room link needs the server's HTTPS join page (PRACTICE_ROOM_PUBLIC_URL).
  const linkReady = practiceRoom && room.data?.publicUrl === true;
  const linkNote = !practiceRoom
    ? 'Coming in the next update'
    : room.isLoading
      ? 'Checking…'
      : linkReady
        ? undefined
        : 'Needs the HTTPS address';

  const remember = (next: { prepId?: string; who?: Who | null; minutes?: PracticeMinutes }) => {
    if (fixedPrepId) return;
    // The address keeps the choices, so Back and a reload come back to them.
    navigate(
      learnPaths.practiceHubFor({
        prepId: (next.prepId ?? prepId) || null,
        with: next.who === undefined ? who : next.who,
        minutes: next.minutes ?? minutes,
      }),
      { replace: true },
    );
  };
  const choose = (next: Who) => {
    setWho(next);
    remember({ who: next });
  };

  return (
    <div className="practice-start">
      <section className="practice-step" aria-labelledby="practice-who">
        <h2 id="practice-who" className="t-h2">
          1. Who asks the questions?
        </h2>
        <div className="practice-who" role="group" aria-label="Who asks the questions">
          <WhoCard
            icon="bot"
            title="Offerpath AI"
            line="A voice interview with your camera on. It follows up on weak answers and coaches pace and eye contact."
            needs={
              surface === 'desktop'
                ? 'This PC · microphone, camera, your OpenAI key'
                : 'Microphone and camera (HTTPS), your OpenAI key'
            }
            selected={who === 'ai'}
            onClick={() => choose('ai')}
          />
          <WhoCard
            icon="volume"
            title="A WhatsApp or Teams call"
            line="A friend calls and asks. Offerpath listens and gives feedback after each of your answers, never before."
            needs={
              surface === 'desktop'
                ? 'Windows, headphones, your OpenAI key'
                : 'The Offerpath desktop app on Windows'
            }
            selected={who === 'call'}
            onClick={() => choose('call')}
          />
          <WhoCard
            icon="link"
            title="A friend, by link"
            line="Your friend joins from a browser link and asks the questions. Hints only while they are in the room."
            needs="A camera and microphone; your friend needs only a browser"
            selected={who === 'link'}
            disabled={!linkReady}
            badge={linkNote}
            onClick={() => (linkReady ? choose('link') : undefined)}
          />
          <WhoCard
            icon="mic"
            title="The same room"
            line="A friend asks in person, the laptop or phone between you. Answers from your CV appear for you to practise with."
            needs="Your OpenAI key"
            selected={who === 'room'}
            onClick={() => choose('room')}
          />
        </div>
      </section>

      <section className="practice-step" aria-labelledby="practice-how">
        <div className="practice-how-row">
          <h2 id="practice-how" className="t-h2">
            2. How long?
          </h2>
          <SegmentedControl
            label="How long"
            value={`${minutes}`}
            options={LENGTHS}
            onChange={(v) => {
              const next = Number(v) as PracticeMinutes;
              setMinutes(next);
              remember({ minutes: next });
            }}
          />
          {fixedPrepId ? null : (
            <Field label="Questions from" className="practice-from">
              <Select
                aria-label="Interview prep"
                value={prepId}
                onChange={(e) => {
                  setPrepId(e.target.value);
                  remember({ prepId: e.target.value });
                }}
              >
                <option value="">General practice (no interview)</option>
                {readyPreps.map((p) => (
                  <option key={p.id} value={p.id}>
                    {[p.company, p.role].filter(Boolean).join(' · ') || 'Interview'}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        {who && who !== 'ai' ? (
          <p className="t-small" style={{ margin: 0 }}>
            Your friend sets the pace: about {FRIEND_QUESTIONS[minutes]} questions in {minutes}{' '}
            minutes.
          </p>
        ) : null}
      </section>

      {who === 'ai' ? <VoiceInterviewSetup prepId={chosenPrep} minutes={minutes} /> : null}
      {who === 'call' ? <PracticeCallSetup prepId={chosenPrep} /> : null}
      {who === 'link' && linkReady ? (
        <div className="row g3 wrap items-center">
          {chosenPrep ? (
            <PractiseRoomButton prepId={chosenPrep} />
          ) : (
            <Button icon="userPlus" onClick={() => navigate(learnPaths.practiceRooms)}>
              Open a room
            </Button>
          )}
          <LearnLink to={learnPaths.practiceRooms} className="t-small">
            Past rooms
          </LearnLink>
        </div>
      ) : null}
      {who === 'room' ? <LivePracticeSetup prepId={chosenPrep} /> : null}
    </div>
  );
}

function parseWho(value: string | null | undefined): Who | null {
  return value === 'ai' || value === 'call' || value === 'link' || value === 'room' ? value : null;
}

function parseMinutes(value: string | number | null | undefined): PracticeMinutes {
  const n = Number(value);
  return n === 5 || n === 30 ? n : 15;
}

function WhoCard({
  icon,
  title,
  line,
  needs,
  selected,
  onClick,
  disabled,
  badge,
}: {
  icon: IconName;
  title: string;
  line: string;
  needs: string;
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <button
      type="button"
      className={`practice-who-card${selected ? ' is-selected' : ''}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name={icon} size={22} />
      <strong className="t-h3">{title}</strong>
      <span className="t-small">{line}</span>
      <span className="t-caption">{needs}</span>
      {badge ? (
        <Badge size="sm" variant="neutral">
          {badge}
        </Badge>
      ) : null}
    </button>
  );
}

/** Every past practice, newest first: AI interviews, calls, rooms and same-room sessions. */
export function mergePastPractice(input: {
  interviews: {
    id: string;
    prepId?: string | null;
    mode?: string;
    prepTitle: string;
    startedAt: string;
    overallScore: number | null;
    answered: number;
    status: string;
  }[];
  calls: {
    id: string;
    prepId?: string | null;
    title: string;
    startedAt: string;
    averageScore: number | null;
    answered: number;
    questions: number;
  }[];
  rooms: {
    id: string;
    prepId?: string | null;
    title: string;
    createdAt: string;
    exchanges: number;
  }[];
  /** Practice rooms (a friend by link); optional for callers that have none. */
  linkRooms?: {
    id: string;
    prepId?: string | null;
    title: string;
    createdAt: string;
    exchanges: number;
    averageScore: number | null;
  }[];
}): PastPractice[] {
  const items: PastPractice[] = [
    ...input.interviews.map((m) => ({
      id: `mock-${m.id}`,
      kind: (m.mode === 'VOICE' ? 'ai-voice' : 'ai-typed') as PastPractice['kind'],
      title: m.prepTitle,
      prepId: m.prepId ?? null,
      at: m.startedAt,
      score: m.overallScore,
      detail:
        m.status === 'IN_PROGRESS'
          ? `In progress · ${m.answered} answered`
          : `${m.answered} ${m.answered === 1 ? 'answer' : 'answers'}`,
      path: learnPaths.mockInterview(m.id),
    })),
    ...input.calls.map((c) => ({
      id: `call-${c.id}`,
      kind: 'call' as const,
      title: c.title,
      prepId: c.prepId ?? null,
      at: c.startedAt,
      score: c.averageScore,
      detail: `${c.answered}/${c.questions} answered`,
      path: learnPaths.practiceCall(c.id),
    })),
    ...input.rooms.map((r) => ({
      id: `room-${r.id}`,
      kind: 'room' as const,
      title: r.title,
      prepId: r.prepId ?? null,
      at: r.createdAt,
      score: null,
      detail: `${r.exchanges} ${r.exchanges === 1 ? 'question' : 'questions'}`,
      path: learnPaths.livePracticeSession(r.id),
    })),
    ...(input.linkRooms ?? []).map((r) => ({
      id: `link-${r.id}`,
      kind: 'link' as const,
      title: r.title,
      prepId: r.prepId ?? null,
      at: r.createdAt,
      score: r.averageScore,
      detail: `${r.exchanges} ${r.exchanges === 1 ? 'question' : 'questions'}`,
      path: learnPaths.practiceRoom(r.id),
    })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

/** Past practice of every kind, as a table; `prepId` keeps one interview's (the workspace). */
export function PastPracticeList({
  prepId = null,
  title = 'Recent reports',
}: {
  prepId?: string | null;
  title?: string;
}) {
  const interviews = useMockInterviews();
  const calls = usePracticeCalls();
  const rooms = useLivePractices();
  const linkRooms = useRooms();
  const [shown, setShown] = useState(PAGE);
  const items = useMemo(
    () =>
      mergePastPractice({
        interviews: interviews.data ?? [],
        calls: calls.data ?? [],
        rooms: rooms.data ?? [],
        linkRooms: linkRooms.data ?? [],
      }).filter((item) => !prepId || item.prepId === prepId),
    [interviews.data, calls.data, rooms.data, linkRooms.data, prepId],
  );
  const loading = interviews.isLoading || calls.isLoading || rooms.isLoading;
  const failed = [interviews, calls, rooms].filter((q) => q.error);

  let body: ReactNode;
  if (loading && items.length === 0) body = <Spinner label="Loading your practice" />;
  else if (items.length === 0)
    body = <div className="t-small">Nothing yet. Pick who asks, and how long, above.</div>;
  else
    body = (
      <>
        <table className="practice-reports" aria-label="Past practice">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Who asked</th>
              <th scope="col">For</th>
              <th scope="col">Score</th>
              <th scope="col">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.slice(0, shown).map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="t-small">{formatWhen(item.at)}</div>
                  <div className="t-caption">{item.detail}</div>
                </td>
                <td>{KIND_LABEL[item.kind]}</td>
                <td className="truncate">{item.title}</td>
                <td>
                  {item.score !== null ? (
                    <ScoreChip score={item.score} size="sm" />
                  ) : (
                    <span className="t-caption">No score</span>
                  )}
                </td>
                <td>
                  <LearnLink to={item.path} aria-label={`Open the report: ${item.title}`}>
                    Report <Icon name="chevronRight" size={14} />
                  </LearnLink>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length > shown ? (
          <div className="mt3">
            <Button size="sm" variant="ghost" onClick={() => setShown((n) => n + PAGE)}>
              Show more
            </Button>
          </div>
        ) : null}
      </>
    );

  return (
    <SidePanel title={title}>
      {failed.length > 0 ? (
        <Alert status="warning" className="mb3">
          Some of your practice didn’t load. Refresh the page to try again.
        </Alert>
      ) : null}
      {body}
    </SidePanel>
  );
}

/** "Practise" on an interview: its workspace's Practice tab. */
export function PractiseButton({
  prepId,
  size,
  variant = 'primary',
}: {
  prepId: string;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary';
}) {
  const navigate = useLearnNavigate();
  return (
    <Button
      variant={variant}
      size={size}
      icon="mic"
      onClick={() => navigate(learnPaths.interviewPrep(prepId, 'practice'))}
    >
      Practise
    </Button>
  );
}

export type { PracticeChoice };
