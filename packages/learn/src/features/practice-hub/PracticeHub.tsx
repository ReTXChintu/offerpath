import {
  Alert,
  Badge,
  Button,
  Field,
  Icon,
  PageHeader,
  Panel,
  Select,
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
} from '../../context';
import { useInterviewPreps, useMockInterviews } from '../../lib/interview-prep';
import { useLivePractices } from '../../lib/live-practice';
import { usePracticeCalls } from '../../lib/practice-call';
import { useRooms } from '../../lib/practice-room/api';
import { formatWhen } from '../../lib/when';
import { formatScore, scoreVariant } from '../interview-prep/shared';
import { LivePracticeSetup } from '../live-practice/LivePracticeList';
import { PracticeCallSetup } from '../practice-call/PracticeCallList';
import { PractiseRoomButton } from '../practice-room/PractiseRoomButton';
import { VoiceInterviewSetup } from '../voice-interview/VoiceInterviewSetup';

/** One past practice of any kind, for the list. */
export interface PastPractice {
  id: string;
  kind: 'ai-voice' | 'ai-typed' | 'call' | 'link' | 'room';
  title: string;
  at: string;
  /** Out of 10. */
  score: number | null;
  detail: string;
  path: string;
}

const KIND_LABEL: Record<PastPractice['kind'], string> = {
  'ai-voice': 'AI interview · voice',
  'ai-typed': 'AI interview · typed',
  call: 'Call with a partner',
  link: 'Offerpath call link',
  room: 'Same room',
};

const PAGE = 20;

/**
 * Learn → Practice (docs/mock-interview.md, "The Practice hub"): every way
 * to practise an interview in one place. With Offerpath AI (a voice
 * interview), or with a partner: monitor a WhatsApp or Teams call, send a
 * call link from Offerpath (the practice room, once it ships), or practise
 * in the same room. An optional prep at the top goes into whichever starts.
 * Past practice of every kind below.
 */
export function PracticeHub({
  initialPrepId = null,
  initialWith = null,
  practiceRoom = false,
}: {
  initialPrepId?: string | null;
  initialWith?: string | null;
  /** Whether this app has the practice room (`/practice-room`) yet. */
  practiceRoom?: boolean;
}) {
  const preps = useInterviewPreps();
  const surface = useSurface();
  const navigate = useLearnNavigate();
  const [prepId, setPrepId] = useState<string>(initialPrepId ?? '');
  const [choice, setChoice] = useState<PracticeChoice | null>(parseChoice(initialWith));
  // A link to the hub while it's open (an old entry point, the prep's
  // "Practise") changes the address: follow it.
  const [seen, setSeen] = useState({ prepId: initialPrepId, with: initialWith });
  if (seen.prepId !== initialPrepId || seen.with !== initialWith) {
    setSeen({ prepId: initialPrepId, with: initialWith });
    setPrepId(initialPrepId ?? '');
    setChoice(parseChoice(initialWith));
  }
  const readyPreps = (preps.data ?? []).filter((p) => p.status === 'READY');
  const partner =
    choice === 'partner' || choice === 'call' || choice === 'link' || choice === 'room';

  const choose = (next: PracticeChoice) => {
    setChoice(next);
    // The address keeps the choice, so Back and a reload come back to it.
    navigate(learnPaths.practiceHubFor({ prepId: prepId || null, with: next }), { replace: true });
  };

  return (
    <div className="practice-hub">
      <PageHeader
        eyebrow="Grow"
        title="Interview practice"
        subtitle="Practise an interview out loud: with Offerpath’s AI interviewer, or with a friend. Everything is for practice, never for a real interview."
      />

      <div className="practice-hub-top">
        <Field
          label="Interview prep (optional)"
          hint="Its job description and your CV guide the questions and the feedback."
        >
          <Select
            aria-label="Interview prep"
            value={prepId}
            onChange={(e) => {
              setPrepId(e.target.value);
              navigate(
                learnPaths.practiceHubFor({ prepId: e.target.value || null, with: choice }),
                { replace: true },
              );
            }}
          >
            <option value="">No prep</option>
            {readyPreps.map((p) => (
              <option key={p.id} value={p.id}>
                {[p.role, p.company].filter(Boolean).join(' at ') || 'Interview prep'}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="practice-choices" role="group" aria-label="How to practise">
        <ChoiceCard
          icon="bot"
          title="With Offerpath AI"
          line="A voice interview: the AI interviewer asks, you answer out loud with your camera on. A report at the end, with how you came across."
          needs="Microphone, your OpenAI key; a camera for coaching."
          selected={choice === 'ai'}
          onClick={() => choose('ai')}
          big
        />
        <ChoiceCard
          icon="userPlus"
          title="With a partner"
          line="A friend asks the questions. Offerpath listens and gives feedback on your own answers."
          needs="A friend, on a call or in the same room."
          selected={partner}
          onClick={() => choose('partner')}
          big
        />
      </div>

      {choice === 'ai' ? <VoiceInterviewSetup prepId={prepId || null} /> : null}

      {partner ? (
        <section className="col g4" aria-label="With a partner">
          <div
            className="practice-partner"
            role="group"
            aria-label="Ways to practise with a partner"
          >
            <ChoiceCard
              icon="volume"
              title="Monitor a WhatsApp or Teams call"
              line="Offerpath hears your call and shows feedback after each of your answers, never before."
              needs={
                surface === 'desktop'
                  ? 'Windows, headphones, your OpenAI key.'
                  : 'The Offerpath desktop app on Windows, headphones, your OpenAI key.'
              }
              selected={choice === 'call'}
              onClick={() => choose('call')}
            />
            <ChoiceCard
              icon="link"
              title="Send a call link from Offerpath"
              line="Your friend joins from a browser link: no WhatsApp or Teams needed."
              needs="A camera and microphone; your friend needs only a browser."
              selected={choice === 'link'}
              disabled={!practiceRoom}
              badge={practiceRoom ? undefined : 'Coming in the next update'}
              onClick={() => (practiceRoom ? choose('link') : undefined)}
            />
            <ChoiceCard
              icon="mic"
              title="In the same room (phone on the table)"
              line="Your partner asks; answers from your CV appear for you to practise with."
              needs="Your OpenAI key; the laptop or phone between you."
              selected={choice === 'room'}
              onClick={() => choose('room')}
              small
            />
          </div>
          {choice === 'call' ? <PracticeCallSetup prepId={prepId || null} /> : null}
          {choice === 'link' && practiceRoom ? (
            <div className="row g3 wrap items-center">
              {prepId ? (
                <PractiseRoomButton prepId={prepId} />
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
          {choice === 'room' ? <LivePracticeSetup prepId={prepId || null} /> : null}
        </section>
      ) : null}

      <PastPracticeList />
    </div>
  );
}

function parseChoice(value: string | null | undefined): PracticeChoice | null {
  return value === 'ai' ||
    value === 'partner' ||
    value === 'call' ||
    value === 'link' ||
    value === 'room'
    ? value
    : null;
}

function ChoiceCard({
  icon,
  title,
  line,
  needs,
  selected,
  onClick,
  disabled,
  badge,
  big,
  small,
}: {
  icon: IconName;
  title: string;
  line: string;
  needs: string;
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
  badge?: string;
  big?: boolean;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      className={`card practice-choice${selected ? ' is-selected' : ''}${big ? ' is-big' : ''}${small ? ' is-small' : ''}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="row items-center g3">
        <span className="practice-choice-icon" aria-hidden>
          <Icon name={icon} size={big ? 22 : 18} />
        </span>
        <span className={big ? 't-h3' : 't-h4'}>{title}</span>
        {badge ? (
          <Badge size="sm" variant="neutral">
            {badge}
          </Badge>
        ) : null}
      </span>
      <span className="t-small">{line}</span>
      <span className="t-caption">Needs: {needs}</span>
    </button>
  );
}

/** Every past practice, newest first: AI interviews, calls and same-room sessions. */
export function mergePastPractice(input: {
  interviews: {
    id: string;
    mode?: string;
    prepTitle: string;
    startedAt: string;
    overallScore: number | null;
    answered: number;
    status: string;
  }[];
  calls: {
    id: string;
    title: string;
    startedAt: string;
    averageScore: number | null;
    answered: number;
    questions: number;
  }[];
  rooms: { id: string; title: string; createdAt: string; exchanges: number }[];
  /** Practice rooms (a call link from Offerpath); optional for callers that have none. */
  linkRooms?: {
    id: string;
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
      at: c.startedAt,
      score: c.averageScore,
      detail: `${c.answered}/${c.questions} answered`,
      path: learnPaths.practiceCall(c.id),
    })),
    ...input.rooms.map((r) => ({
      id: `room-${r.id}`,
      kind: 'room' as const,
      title: r.title,
      at: r.createdAt,
      score: null,
      detail: `${r.exchanges} ${r.exchanges === 1 ? 'question' : 'questions'}`,
      path: learnPaths.livePracticeSession(r.id),
    })),
    ...(input.linkRooms ?? []).map((r) => ({
      id: `link-${r.id}`,
      kind: 'link' as const,
      title: r.title,
      at: r.createdAt,
      score: r.averageScore,
      detail: `${r.exchanges} ${r.exchanges === 1 ? 'question' : 'questions'}`,
      path: learnPaths.practiceRoom(r.id),
    })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

function PastPracticeList() {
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
      }),
    [interviews.data, calls.data, rooms.data, linkRooms.data],
  );
  const loading = interviews.isLoading || calls.isLoading || rooms.isLoading;
  const failed = [interviews, calls, rooms, linkRooms].filter((q) => q.error);

  let body: ReactNode;
  if (loading && items.length === 0) body = <Spinner label="Loading your practice" />;
  else if (items.length === 0)
    body = <div className="t-small">Nothing yet. Pick a way to practise above.</div>;
  else
    body = (
      <>
        <ul className="practice-past" aria-label="Past practice">
          {items.slice(0, shown).map((item) => (
            <li key={item.id}>
              <LearnLink to={item.path} className="practice-past-row">
                <span className="practice-past-kind">
                  <Badge size="sm" variant={item.kind.startsWith('ai') ? 'info' : 'neutral'}>
                    {KIND_LABEL[item.kind]}
                  </Badge>
                </span>
                <span className="practice-past-main">
                  <span className="t-small truncate" style={{ fontWeight: 600 }}>
                    {item.title}
                  </span>
                  <span className="t-caption">
                    {formatWhen(item.at)} · {item.detail}
                  </span>
                </span>
                {item.score !== null ? (
                  <Badge variant={scoreVariant(item.score)} size="sm" title="Score out of 10">
                    {formatScore(item.score)}
                  </Badge>
                ) : (
                  <span className="t-caption">No score</span>
                )}
                <Icon name="chevronRight" size={14} />
              </LearnLink>
            </li>
          ))}
        </ul>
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
    <Panel title="Past practice">
      {failed.length > 0 ? (
        <Alert status="warning" className="mb3">
          Some of your practice didn’t load. Refresh the page to try again.
        </Alert>
      ) : null}
      {body}
    </Panel>
  );
}

/** "Practise" on a prep: the Practice hub with this prep chosen. */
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
      onClick={() => navigate(learnPaths.practiceHubFor({ prepId }))}
    >
      Practise
    </Button>
  );
}
