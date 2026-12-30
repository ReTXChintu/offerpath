import {
  Badge,
  Button,
  Chips,
  CircularProgress,
  EmptyState,
  PageLayout,
  Panel,
  ProgressBar,
  Select,
  SidePanel,
  Stat,
} from '@offerpath/ui';
import type { ReactNode } from 'react';

import { RequestError } from '../../components/AiOffline';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';
import { isInterview, useCalendarReminders, type CalendarItem } from '../../lib/calendar';
import { useDayPlan } from '../../lib/day';
import { useInterviewPreps } from '../../lib/interview-prep';
import { interviewReadiness, useLearnTrack } from '../learn/tracks';
import {
  useAddSkillGap,
  useTodayPlan,
  type GoalView,
  type SkillGapView,
  type TodayPlanView,
} from '../../lib/plan';
import { countdown } from '../../lib/when';
import { useLearnSummary } from '../learn/data';
import { nextInterview } from '../learn/goal';
import { TodayLearnCard } from '../learn/TodayLearnCard';

import { MORNING_TIMES, useMorningTime, type MorningTime } from './morning';
import { EmployersWaitingPanel } from './EmployersWaiting';
import { StartMyDay } from './StartMyDay';

/**
 * Today: the home screen (the redesign, change 1). A plain heading that says
 * the most pressing fact ("Interview today at 16:00", "3 things need you"),
 * the employers waiting for an answer, then "Start my day": one plan of about 35 minutes played like a list. Next
 * to it the next interview; under it what is coming up, the goal and streak,
 * and Learn's card.
 *
 * `agent` is the desktop's slot for the local agent; `side` adds panels to
 * the side column (the web app's "Waiting for your desktop", the desktop's
 * morning reminder).
 */
export function TodayPage({ agent, side }: { agent?: ReactNode; side?: ReactNode }) {
  const day = useDayPlan();
  const today = useTodayPlan();
  const now = new Date();

  return (
    <PageLayout
      className="today-page"
      eyebrow={formatNow(now)}
      title={day.data?.plan.heading ?? 'Today'}
      side={
        <>
          <NextInterview />
          {side}
          {today.data ? <SkillGaps gaps={today.data.skillGaps} /> : null}
        </>
      }
    >
      <EmployersWaitingPanel />
      <StartMyDay />
      <div className="today-cards">
        <ComingUpCard />
        <GoalCard plan={today.data} />
        {agent ?? (today.data ? <HuntCard plan={today.data} /> : null)}
      </div>
      <Panel>
        <TodayLearnCard />
      </Panel>
    </PageLayout>
  );
}

function formatNow(d: Date): string {
  const date = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${date} · ${time}`;
}

const shortWhen = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Today ${time}`;
  if (d.toDateString() === tomorrow.toDateString()) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })} ${time}`;
};

/** The next interview with a prep: readiness and the way into its workspace. */
function NextInterview() {
  const navigate = useLearnNavigate();
  const preps = useInterviewPreps();
  const prep = nextInterview(preps.data);
  // Readiness: practice questions and the Learn track (docs/learn.md "Learn tracks").
  const track = useLearnTrack(prep);
  if (!prep) {
    return (
      <SidePanel title="No interview coming up" tone="dashed">
        <div className="t-small text-secondary">
          Got an interview call? Make a workspace for it: questions, a plan and how you fit the job.
        </div>
        <div>
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            onClick={() => navigate(learnPaths.interviewPrepNew)}
          >
            Prepare for an interview
          </Button>
        </div>
      </SidePanel>
    );
  }
  const readiness = interviewReadiness(prep, track);
  const lessons = prep.lessons ?? [];
  const mocks = prep.mockInterviews ?? [];
  const learned = lessons.filter((l) => l.learnedAt).length;
  const lastMock = mocks.find((m) => m.overallScore !== null);
  const when = new Date(prep.scheduledAt);
  const title = prep.company ?? prep.role ?? 'Your interview';
  return (
    <SidePanel
      tone="focus"
      eyebrow={`Next interview · ${countdown(prep.scheduledAt)}`}
      eyebrowTone="needs-you"
      title={title}
      labelledBy="next-interview-h"
    >
      <div className="t-small text-secondary">
        {[
          prep.role && prep.company ? prep.role : null,
          when.toLocaleString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {readiness !== null ? (
        <div className="col g1">
          <div className="row justify-between t-small">
            <span>Readiness</span>
            <strong className="t-display-num">{readiness}%</strong>
          </div>
          <ProgressBar pct={readiness} label="Readiness" />
        </div>
      ) : null}
      <ul className="today-facts">
        <li>
          <span>Questions answered</span>
          <span className="text-secondary">
            {prep.progress.answered} of {prep.progress.total}
          </span>
        </li>
        {lessons.length > 0 ? (
          <li>
            <span>Learn first</span>
            <span className="text-secondary">
              {learned} of {lessons.length} lessons
            </span>
          </li>
        ) : null}
        <li>
          <span>Mock interviews</span>
          <span className="text-secondary">
            {mocks.length}
            {typeof lastMock?.overallScore === 'number'
              ? ` · last ${lastMock.overallScore}/10`
              : ''}
          </span>
        </li>
      </ul>
      <div className="row g2 wrap">
        <Button variant="primary" onClick={() => navigate(learnPaths.interviewPrep(prep.id))}>
          Open workspace
        </Button>
        <Button
          variant="secondary"
          onClick={() => navigate(learnPaths.practiceHubFor({ prepId: prep.id, with: 'ai' }))}
        >
          Practise
        </Button>
      </div>
    </SidePanel>
  );
}

/** The next few interviews and events, from the calendar. */
function ComingUpCard() {
  const { data } = useCalendarReminders();
  const now = Date.now();
  const items = (data?.items ?? [])
    .filter((i: CalendarItem) => new Date(i.startsAt).getTime() >= now - 30 * 60_000)
    .sort((a, b) => (a.startsAt < b.startsAt ? -1 : 1))
    .slice(0, 4);
  return (
    <SidePanel
      title="Coming up"
      labelledBy="coming-up-h"
      action={
        <LearnLink to={learnPaths.calendar} className="link t-small">
          Calendar
        </LearnLink>
      }
    >
      {items.length === 0 ? (
        <div className="t-small text-secondary">Nothing in the next few days.</div>
      ) : (
        <ul className="today-upcoming">
          {items.map((item) => (
            <li key={item.id}>
              <span
                className={
                  isInterview(item) ? 'text-needs-you today-when' : 'text-secondary today-when'
                }
              >
                {shortWhen(item.startsAt)}
              </span>
              <span className="today-upcoming-title">{item.title}</span>
            </li>
          ))}
        </ul>
      )}
    </SidePanel>
  );
}

/** The goal and the streak, with today's minutes as a ring. */
function GoalCard({ plan }: { plan: TodayPlanView | undefined }) {
  const navigate = useLearnNavigate();
  const summary = useLearnSummary().data;
  const goal: GoalView | null = plan?.goal ?? null;
  const hasGoal =
    goal !== null &&
    (goal.targetRoles.length > 0 || goal.targetCompanies.length > 0 || goal.targetDate !== null);
  const minutes = summary?.today.minutes ?? 0;
  const goalMinutes = summary?.goalMinutes ?? 20;
  const streak = summary?.streak.current ?? plan?.streak ?? 0;
  return (
    <SidePanel
      title={
        hasGoal && goal ? `Goal: ${goal.targetRoles.join(' · ') || 'your next role'}` : 'Your goal'
      }
      labelledBy="goal-h"
      action={
        <Button variant="ghost" size="sm" onClick={() => navigate(learnPaths.settings)}>
          {hasGoal ? 'Edit' : 'Set it'}
        </Button>
      }
    >
      <div className="row g3 items-center">
        <CircularProgress
          pct={Math.min(100, Math.round((minutes / Math.max(1, goalMinutes)) * 100))}
          size={56}
          color="var(--highlight)"
        />
        <div className="col g1">
          <strong>{streak}-day streak</strong>
          <span className="t-small text-secondary">
            {minutes} of {goalMinutes} min today
            {summary
              ? ` · ${summary.streak.freeDaysLeft} free day${summary.streak.freeDaysLeft === 1 ? '' : 's'} left`
              : ''}
          </span>
        </div>
      </div>
      {hasGoal && goal ? (
        <>
          {goal.targetCompanies.length > 0 ? <Chips items={goal.targetCompanies} max={6} /> : null}
          <div className="grid grid-2 g3">
            <Stat
              label="Days left"
              value={goal.daysLeft ?? '—'}
              tone={goal.daysLeft !== null && goal.daysLeft < 14 ? 'warning' : 'default'}
            />
            <Stat label="Locations" value={goal.locations.join(', ') || '—'} />
          </div>
        </>
      ) : (
        <div className="t-small text-secondary">
          Set the roles, companies and date you are aiming for, and every day plans toward them.
        </div>
      )}
    </SidePanel>
  );
}

/** Without the desktop's agent card (the web app): what the hunt waits on. */
function HuntCard({ plan }: { plan: TodayPlanView }) {
  const navigate = useLearnNavigate();
  const { todos } = plan.hunt;
  return (
    <SidePanel
      title="Hunt"
      labelledBy="hunt-h"
      action={
        <Button variant="ghost" size="sm" onClick={() => navigate(learnPaths.applications)}>
          All applications
        </Button>
      }
    >
      {todos.length === 0 ? (
        <div className="t-small text-secondary">
          Nothing waiting for you. The hunt carries on by itself.
        </div>
      ) : (
        <div className="row g2 items-center wrap">
          <Badge variant="highlight">{todos.length} need you</Badge>
          <span className="t-small text-secondary">
            {plan.hunt.approvals} to approve · {plan.hunt.questions} with questions
          </span>
        </div>
      )}
      {!plan.desktopOnline ? (
        <div className="t-caption text-secondary">
          Your desktop is offline: the hunt waits for it. What it last synced is shown.
        </div>
      ) : null}
      <div>
        <Button size="sm" variant="secondary" onClick={() => navigate('/review-queue')}>
          Open the review queue
        </Button>
      </div>
    </SidePanel>
  );
}

/** The desktop's morning notification time ("Start my day" never starts by itself). */
export function MorningSetting() {
  const [time, setTime] = useMorningTime();
  return (
    <SidePanel title="Morning reminder" labelledBy="morning-h">
      <div className="t-small text-secondary">
        A notification when your day is ready. One click opens Start my day; it never starts by
        itself.
      </div>
      <Select
        aria-label="Morning reminder time"
        value={time}
        size="sm"
        onChange={(e) => setTime(e.target.value as MorningTime)}
      >
        {MORNING_TIMES.map((t) => (
          <option key={t} value={t}>
            {t === 'off' ? 'Off' : t}
          </option>
        ))}
      </Select>
    </SidePanel>
  );
}

function SkillGaps({ gaps }: { gaps: SkillGapView[] }) {
  const add = useAddSkillGap();
  const navigate = useLearnNavigate();
  if (gaps.length === 0) {
    return (
      <SidePanel title="Skill gaps">
        <EmptyState
          dashed={false}
          icon="target"
          title="No gaps found yet"
          description="Skills your best-match jobs ask for, and you don't have yet, appear here."
        />
      </SidePanel>
    );
  }
  return (
    <SidePanel title="Skill gaps">
      <div className="t-caption">What your best-match jobs keep asking for.</div>
      <div>
        {gaps.map((gap) => (
          <div key={gap.skill} className="today-row">
            <div style={{ minWidth: 0 }}>
              <div className="t-h4" style={{ fontSize: 13.5 }}>
                {gap.skill}
              </div>
              <div className="t-caption">
                {gap.jobs} {gap.jobs === 1 ? 'job' : 'jobs'}
                {gap.plugin
                  ? ` · ${gap.plugin.name}`
                  : gap.technology
                    ? ''
                    : ' · no Learn plugin yet'}
              </div>
            </div>
            {gap.plugin ? (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Learn ${gap.skill}`}
                onClick={() =>
                  navigate(
                    gap.plugin!.lessonId
                      ? learnPaths.learnLesson(gap.plugin!.pluginId, gap.plugin!.lessonId)
                      : learnPaths.learnPlugin(gap.plugin!.pluginId),
                  )
                }
              >
                Learn
              </Button>
            ) : gap.onRoadmap ? (
              <Badge variant="success" size="sm">
                On your roadmap
              </Badge>
            ) : gap.technology ? (
              <Button
                size="sm"
                variant="secondary"
                icon="plus"
                loading={add.isPending && add.variables === gap.technology.id}
                onClick={() => add.mutate(gap.technology!.id)}
              >
                Add to roadmap
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      <RequestError error={add.error} className="mt3" />
    </SidePanel>
  );
}
